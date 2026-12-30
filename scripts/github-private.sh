#!/usr/bin/env bash
# Kirim riwayat main yang sudah di-commit saja. Jangan ubah visibilitas, paksa
# push, atau menggabungkan riwayat yang tidak berkaitan.
set -euo pipefail
cd "$(dirname "$0")/.."
export GH_HOST=github.com GH_PROMPT_DISABLED=1 GIT_TERMINAL_PROMPT=0
gagal() { printf '%s\n' "$*" >&2; exit 1; }
[[ $# -eq 1 ]] || gagal 'Gunakan ./scripts/github-private.sh NAMA_AKUN_GITHUB'
command -v gh >/dev/null || gagal 'GitHub CLI (gh) diperlukan.'
[[ "$(git branch --show-current)" == main ]] || gagal 'Jalankan dari cabang main.'
git diff --quiet && git diff --cached --quiet || gagal 'Masih ada perubahan kode yang belum di-commit.'
if git log --format= --name-only main | grep -Ei '(^|/)(\.local|\.env[^/]*|node_modules|release|out|backups|docs/PRD\.md)(/|$)|\.(sqlite[^/]*|db|bku|pem|key|csv|xlsx|pdf|log)$'; then
  gagal 'Hentikan push. Periksa berkas data atau keluaran build dalam riwayat.'
fi

account="$(gh api user --jq .login)" || gagal 'Periksa koneksi ke GitHub dan login gh.'
[[ -n "$account" && "$account" == "$1" ]] || gagal 'Akun aktif tidak sesuai dengan pemilik tujuan.'
slug="$account/bukuusaha"
url="https://github.com/$slug"
origin="$(git remote get-url --all origin 2>/dev/null || true)"
periksa_remote(){
  case "$1" in
    "$url"|"$url.git"|"git@github.com:$slug.git"|"git@github.com:$slug") ;;
    *) gagal 'Remote origin tidak cocok dengan tujuan. Tidak ada data dikirim.' ;;
  esac
}
if [[ -n "$origin" ]]; then
  periksa_remote "$origin"
  periksa_remote "$(git remote get-url --push --all origin)"
fi
if ! gh repo view "$slug" --json visibility >/dev/null 2>&1; then
  gh repo create "$slug" --private --description 'Pembukuan desktop offline untuk percetakan dan desain'
fi
pastikan_privat(){
  [[ "$(gh repo view "$slug" --json visibility --jq .visibility)" == PRIVATE ]] ||
    gagal 'Repositori belum terverifikasi privat. Push dihentikan.'
}
pastikan_privat
if [[ -z "$origin" ]]; then
  git remote add origin "$url.git"
  periksa_remote "$(git remote get-url --all origin)"
  periksa_remote "$(git remote get-url --push --all origin)"
fi
git_github(){
  git -c credential.https://github.com.helper= \
      -c 'credential.https://github.com.helper=!gh auth git-credential' "$@"
}
refs="$(git_github ls-remote --heads origin)"
if [[ -n "$refs" ]]; then
  if ! grep -q 'refs/heads/main$' <<<"$refs"; then
    gagal 'Repositori telah berisi cabang lain tanpa main. Tidak ada data dikirim.'
  fi
  git_github fetch --no-tags origin refs/heads/main
  git merge-base --is-ancestor FETCH_HEAD main ||
    gagal 'Riwayat main di GitHub berbeda. Tidak ada riwayat yang ditimpa.'
fi
git_github push -u origin refs/heads/main:refs/heads/main
local_sha="$(git rev-parse main)"
remote_sha="$(git_github ls-remote --heads origin refs/heads/main | cut -f1)"
[[ "$local_sha" == "$remote_sha" ]] || gagal 'Commit di server belum dapat diverifikasi.'
pastikan_privat
printf 'Terverifikasi privat · %s · main · %s\n' "$url" "$remote_sha"
