#!/usr/bin/env bash
# Save LKLK generation results to this computer (macOS / Linux).
# Default folder: the system Downloads folder. Use --dir to choose another folder.
# Usage: bash download.sh [--dir <folder>] <result url>...
# One line per URL: SAVED<TAB>path<TAB>bytes  or  FAILED<TAB>url<TAB>reason. Exit code 1 if any URL failed.
# Existing files are never overwritten; a numbered name is used instead.
set -u

USER_AGENT='lklk-plugin-download'
dir=''
urls=()
while [ $# -gt 0 ]; do
  case "$1" in
    --dir)
      if [ $# -lt 2 ]; then echo 'FAILED	-	--dir needs a folder' ; exit 2; fi
      dir=$2; shift 2 ;;
    --) shift; while [ $# -gt 0 ]; do urls+=("$1"); shift; done ;;
    *) urls+=("$1"); shift ;;
  esac
done
if [ ${#urls[@]} -eq 0 ]; then echo 'FAILED	-	no result URL given'; exit 2; fi
if ! command -v curl >/dev/null 2>&1; then echo 'FAILED	-	curl is not installed'; exit 2; fi

default_dir() {
  case "$(uname -s)" in
    Darwin) printf '%s\n' "$HOME/Downloads" ;;
    MINGW*|MSYS*|CYGWIN*)
      # Git Bash on Windows: ask Windows for its Downloads folder (the browsers' default).
      local win
      win=$(powershell.exe -NoProfile -NonInteractive -Command "(New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path" 2>/dev/null | tr -d '\r')
      [ -n "$win" ] || return 1
      if command -v cygpath >/dev/null 2>&1; then cygpath -u "$win"; else printf '%s\n' "$win"; fi ;;
    *)
      local xdg=''
      if command -v xdg-user-dir >/dev/null 2>&1; then xdg=$(xdg-user-dir DOWNLOAD 2>/dev/null); fi
      if [ -n "$xdg" ] && [ "$xdg" != "$HOME" ]; then printf '%s\n' "$xdg"; else printf '%s\n' "$HOME/Downloads"; fi ;;
  esac
}

if [ -z "$dir" ]; then
  if ! dir=$(default_dir); then
    echo 'FAILED	-	cannot find the Windows Downloads folder; run download.ps1 with PowerShell or pass --dir'
    exit 2
  fi
fi
case "$dir" in
  '~') dir=$HOME ;;
  '~/'*) dir="$HOME/${dir#\~/}" ;;
esac
if ! mkdir -p -- "$dir" 2>/dev/null || [ ! -w "$dir" ]; then
  echo "FAILED	-	cannot write to folder: $dir"
  exit 2
fi
dir=$(cd -- "$dir" && pwd)

tmp=''
err=$(mktemp "${TMPDIR:-/tmp}/lklk-download-err.XXXXXX") || { echo 'FAILED	-	cannot create a temporary file'; exit 2; }
cleanup() { [ -n "$tmp" ] && rm -f -- "$tmp"; rm -f -- "$err"; }
trap cleanup EXIT
trap 'exit 130' INT TERM

extension_for() {
  case "$1" in
    image/jpeg) echo .jpg ;; image/png) echo .png ;; image/webp) echo .webp ;; image/gif) echo .gif ;;
    video/mp4) echo .mp4 ;; video/webm) echo .webm ;; video/quicktime) echo .mov ;;
    audio/mpeg) echo .mp3 ;; audio/wav|audio/x-wav) echo .wav ;; audio/mp4|audio/x-m4a) echo .m4a ;; audio/ogg) echo .ogg ;;
    *) echo '' ;;
  esac
}

save_one() {
  local url=$1
  case "$url" in
    https://*|http://localhost:*|http://localhost/*|http://127.0.0.1:*|http://127.0.0.1/*) ;;
    *) echo "FAILED	$url	only https result links can be downloaded"; return 1 ;;
  esac

  local path=${url%%[?#]*}
  local name=${path##*/}
  name=$(printf '%s' "$name" | LC_ALL=C tr -c 'A-Za-z0-9._-' '_' | cut -c1-120)
  while [ "${name#.}" != "$name" ]; do name=${name#.}; done
  [ -n "$name" ] || name='lklk-result'

  tmp=$(mktemp "$dir/.lklk-download.XXXXXX") || { echo "FAILED	$url	cannot create a file in $dir"; return 1; }
  local type
  if ! type=$(curl -fsSL --proto '=https,http' --proto-redir '=https' --retry 3 --retry-delay 2 \
      --connect-timeout 20 --max-time 900 -A "$USER_AGENT" -o "$tmp" -w '%{content_type}' -- "$url" 2>"$err"); then
    local reason
    reason=$(tail -n 1 "$err" 2>/dev/null | sed 's/^curl: //')
    rm -f -- "$tmp"; tmp=''
    echo "FAILED	$url	${reason:-download failed}"
    return 1
  fi
  type=$(printf '%s' "$type" | cut -d';' -f1 | tr -d ' ' | tr 'A-Z' 'a-z')
  local size
  size=$(wc -c < "$tmp" | tr -d ' ')
  case "$type" in
    image/*|video/*|audio/*|application/octet-stream|binary/octet-stream) ;;
    *) rm -f -- "$tmp"; tmp=''; echo "FAILED	$url	server did not return an image, video or audio file (${type:-unknown type})"; return 1 ;;
  esac
  if [ "$size" -eq 0 ]; then rm -f -- "$tmp"; tmp=''; echo "FAILED	$url	downloaded file is empty"; return 1; fi

  case "$name" in
    *.*) ;;
    *) name="$name$(extension_for "$type")" ;;
  esac
  local base=$name ext=''
  case "$name" in *.*) base=${name%.*}; ext=".${name##*.}" ;; esac

  # Reserve the final name atomically (noclobber), so an existing file is never replaced.
  local final="$dir/$name" n=1
  while ! (set -C; : > "$final") 2>/dev/null; do
    if [ $n -gt 999 ]; then rm -f -- "$tmp"; tmp=''; echo "FAILED	$url	too many files named $name"; return 1; fi
    final="$dir/$base-$n$ext"; n=$((n + 1))
  done
  if ! mv -f -- "$tmp" "$final"; then rm -f -- "$tmp" "$final"; tmp=''; echo "FAILED	$url	cannot save into $dir"; return 1; fi
  tmp=''
  # mktemp creates private files; give the saved file the user's normal permissions.
  chmod "$(printf '%o' $((0666 & ~0$(umask))))" -- "$final" 2>/dev/null || true
  echo "SAVED	$final	$size"
}

failed=0
for url in "${urls[@]}"; do
  save_one "$url" || failed=1
done
exit $failed
