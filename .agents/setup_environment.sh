#!/usr/bin/env bash
# Bootstraps the repository's pinned Node, pnpm, dev tools, workspace
# dependencies, and git hooks for cloud environments. Reads CI tool pins from
# .github/workflows/checks.yml.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "$SCRIPT_DIR/.." && pwd)"
CHECKS_YML="$REPO_ROOT/.github/workflows/checks.yml"

INT_RE='^[0-9]+$'
SEMVER_RE='^[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$'
SHA256_RE='^[0-9a-fA-F]{64}$'

# Local-only dev tools not installed by CI workflows.
JUST_VERSION="1.59.0"
PRE_COMMIT_VERSION="4.7.0"

require_match() {
  local name="$1"
  local value="$2"
  local pattern="$3"
  local source_file="$4"
  if [[ ! "$value" =~ $pattern ]]; then
    printf 'Failed to parse %s from %s (got: %s)\n' "$name" "$source_file" "$value" >&2
    return 1
  fi
}

read_min_node_major() {
  awk '
    /^[[:space:]]*#/ { next }
    /^[[:space:]]*node-version:[[:space:]]*/ {
      line = $0
      sub(/^[[:space:]]*node-version:[[:space:]]*/, "", line)
      sub(/[[:space:]]*(#.*)?$/, "", line)
      gsub(/^["'\'']|["'\'']$/, "", line)
      print line
      exit
    }
  ' "$CHECKS_YML"
}

read_pnpm_major() {
  awk '
    /^[[:space:]]*-[[:space:]]*uses:[[:space:]]*pnpm\/action-setup@/ {
      in_step = 1
      next
    }
    in_step && /^[[:space:]]*-[[:space:]]*(uses|name|run):/ {
      in_step = 0
    }
    !in_step || /^[[:space:]]*#/ { next }
    /^[[:space:]]*version:[[:space:]]*/ {
      line = $0
      sub(/^[[:space:]]*version:[[:space:]]*/, "", line)
      sub(/[[:space:]]*(#.*)?$/, "", line)
      gsub(/^["'\'']|["'\'']$/, "", line)
      print line
      exit
    }
  ' "$CHECKS_YML"
}

read_betterleaks_version() {
  awk '
    /^[[:space:]]*-[[:space:]]*name:[[:space:]]*Install betterleaks/ {
      in_step = 1
      next
    }
    in_step && /^[[:space:]]*-[[:space:]]*(uses|name):/ {
      in_step = 0
    }
    !in_step || /^[[:space:]]*#/ { next }
    /betterleaks_[0-9]+\.[0-9]+\.[0-9]+_linux_x64\.tar\.gz/ {
      line = $0
      sub(/^.*betterleaks_/, "", line)
      sub(/_linux_x64\.tar\.gz.*$/, "", line)
      print line
      exit
    }
  ' "$CHECKS_YML"
}

read_betterleaks_sha256() {
  awk '
    /^[[:space:]]*-[[:space:]]*name:[[:space:]]*Install betterleaks/ {
      in_step = 1
      next
    }
    in_step && /^[[:space:]]*-[[:space:]]*(uses|name):/ {
      in_step = 0
    }
    !in_step || /^[[:space:]]*#/ { next }
    /\/tmp\/betterleaks\.tar\.gz/ && /sha256sum -c/ {
      line = $0
      sub(/^[^"]*"/, "", line)
      sub(/[[:space:]].*$/, "", line)
      print line
      exit
    }
  ' "$CHECKS_YML"
}

node_major_of() {
  local node_bin="$1"
  if [ ! -x "$node_bin" ]; then
    printf '0\n'
    return 0
  fi
  "$node_bin" -p 'process.versions.node.split(".")[0]' 2>/dev/null || printf '0\n'
}

write_bashrc_line1() {
  local path_line="$1"
  touch "$HOME/.bashrc"
  if [ "$(head -n 1 "$HOME/.bashrc")" != "$path_line" ]; then
    (
      tmp_rc="$(mktemp "$HOME/.bashrc.XXXXXX")"
      trap 'rm -f "$tmp_rc"' EXIT
      chmod --reference="$HOME/.bashrc" "$tmp_rc"
      {
        printf '%s\n' "$path_line"
        grep -vE '^export PATH="(\$HOME/\.local/node[0-9]+/bin:)?\$HOME/\.local/bin:\$PATH"$' "$HOME/.bashrc" || [ "$?" -eq 1 ]
      } > "$tmp_rc"
      mv "$tmp_rc" "$HOME/.bashrc"
    )
  fi
}

prepend_path_prefix() {
  local prefix="$1"
  case ":${PATH}:" in
    ":${prefix}:"*) ;;
    *) export PATH="${prefix}:${PATH}" ;;
  esac
}

ensure_node_and_bashrc() {
  touch "$HOME/.bashrc"
  local first_line=""
  first_line="$(head -n 1 "$HOME/.bashrc")"

  if [[ "$first_line" =~ ^export\ PATH=.*\$HOME/\.local/node([0-9]+)/bin.*\$HOME/\.local/bin ]]; then
    local existing_major="${BASH_REMATCH[1]}"
    local existing_link="$HOME/.local/node${existing_major}"
    if [ "$existing_major" -ge "$MIN_NODE_MAJOR" ] && [ "$(node_major_of "$existing_link/bin/node")" -ge "$MIN_NODE_MAJOR" ]; then
      prepend_path_prefix "${existing_link}/bin:${HOME}/.local/bin"
      return 0
    fi
  fi

  local node_link="$HOME/.local/node${MIN_NODE_MAJOR}"
  local node_bin=""
  local use_node_link=1

  if [ "$(node_major_of "$node_link/bin/node")" -ge "$MIN_NODE_MAJOR" ]; then
    node_bin="$node_link/bin/node"
  else
    if [ -d "$node_link" ] && [ ! -L "$node_link" ]; then
      printf 'Expected %s to be a symlink, found a directory\n' "$node_link" >&2
      return 1
    fi

    local nvm_dir="${NVM_DIR:-/opt/nvm}"
    if [ -s "$nvm_dir/nvm.sh" ]; then
      node_bin="$(
        set +u
        export NVM_DIR="$nvm_dir"
        export NVM_SYMLINK_CURRENT=false
        . "$NVM_DIR/nvm.sh" --no-use >&2
        resolved="$(nvm which "$MIN_NODE_MAJOR" 2>/dev/null || true)"
        if [ -z "$resolved" ] || [ ! -x "$resolved" ]; then
          nvm install --no-progress "$MIN_NODE_MAJOR" >&2
          resolved="$(nvm which "$MIN_NODE_MAJOR")"
        fi
        printf '%s\n' "$resolved"
      )"
    else
      if [ -L "$node_link" ]; then
        rm -f "$node_link"
        hash -r
      fi
      local active_node
      active_node="$(command -v node 2>/dev/null || true)"
      if [ "$(node_major_of "$active_node")" -ge "$MIN_NODE_MAJOR" ]; then
        node_bin="$(readlink -f "$active_node")"
      else
        printf 'Node >= %s is not on PATH and %s/nvm.sh was not found\n' "$MIN_NODE_MAJOR" "$nvm_dir" >&2
        return 1
      fi
    fi

    if [ "$(node_major_of "$node_bin")" -lt "$MIN_NODE_MAJOR" ]; then
      printf 'Resolved Node binary (%s) has major < %s\n' "$node_bin" "$MIN_NODE_MAJOR" >&2
      return 1
    fi

    local node_prefix
    node_prefix="$(dirname "$(dirname "$node_bin")")"
    case "$node_prefix" in
      /|/usr|/usr/local)
        use_node_link=0
        ;;
      *)
        ln -sfn "$node_prefix" "$node_link"
        hash -r
        ;;
    esac
  fi

  local path_line=""
  if [ "$use_node_link" -eq 1 ]; then
    path_line="export PATH=\"\$HOME/.local/node${MIN_NODE_MAJOR}/bin:\$HOME/.local/bin:\$PATH\""
    write_bashrc_line1 "$path_line"
    prepend_path_prefix "${node_link}/bin:${HOME}/.local/bin"
  else
    path_line='export PATH="$HOME/.local/bin:$PATH"'
    write_bashrc_line1 "$path_line"
    prepend_path_prefix "${HOME}/.local/bin"
  fi
}

remove_corepack_pnpm_shims() {
  local bin_dir="$1"
  [ -d "$bin_dir" ] || return 0
  local name target link_target size
  for name in pnpm pnpx pn pnx; do
    target="${bin_dir}/${name}"
    if [ -L "$target" ]; then
      link_target="$(readlink "$target" 2>/dev/null || true)"
      case "$link_target" in
        *corepack*)
          rm -f "$target"
          ;;
      esac
    elif [ -f "$target" ]; then
      size="$(wc -c < "$target" 2>/dev/null || printf '0')"
      if [ "$size" -lt 4096 ] && grep -q 'corepack' "$target" 2>/dev/null; then
        rm -f "$target"
      fi
    fi
  done
}

ensure_pnpm() {
  local current_pnpm
  current_pnpm="$(pnpm_config_manage_package_manager_versions=false pnpm -v 2>/dev/null || true)"
  if [ "${current_pnpm%%.*}" = "$PNPM_MAJOR" ]; then
    return 0
  fi
  local global_prefix=""
  global_prefix="$(npm prefix -g 2>/dev/null || true)"
  global_prefix="${global_prefix%/}"
  local is_non_system_writable=0
  if [ -n "$global_prefix" ]; then
    case "$global_prefix" in
      /usr|/usr/local) ;;
      *)
        if [ -w "$global_prefix" ] && { [ ! -e "$global_prefix/lib" ] || [ -w "$global_prefix/lib" ]; }; then
          is_non_system_writable=1
        fi
        ;;
    esac
  fi

  if [ "$is_non_system_writable" -eq 1 ]; then
    remove_corepack_pnpm_shims "${global_prefix}/bin"
    npm install --global --no-fund --no-audit "pnpm@${PNPM_MAJOR}"
  else
    remove_corepack_pnpm_shims "${HOME}/.local/bin"
    npm install --global --prefix "$HOME/.local" --no-fund --no-audit "pnpm@${PNPM_MAJOR}"
  fi
  hash -r
  current_pnpm="$(pnpm_config_manage_package_manager_versions=false pnpm -v 2>/dev/null || true)"
  if [ "${current_pnpm%%.*}" != "$PNPM_MAJOR" ]; then
    printf 'Expected pnpm major %s on PATH after install, got: %s (resolved: %s)\n' \
      "$PNPM_MAJOR" "${current_pnpm:-none}" "$(command -v pnpm 2>/dev/null || echo 'not found')" >&2
    return 1
  fi
}

ensure_uv_tools() {
  if ! command -v uv >/dev/null 2>&1; then
    printf 'uv is required in PATH to install rust-just and pre-commit\n' >&2
    return 1
  fi
  if [ "$(just --version 2>/dev/null || true)" != "just ${JUST_VERSION}" ]; then
    uv tool install --force "rust-just==${JUST_VERSION}"
    hash -r
  fi
  if [ "$(pre-commit --version 2>/dev/null || true)" != "pre-commit ${PRE_COMMIT_VERSION}" ]; then
    uv tool install --force "pre-commit==${PRE_COMMIT_VERSION}"
    hash -r
  fi
}

ensure_betterleaks() {
  local current_bl
  current_bl="$(betterleaks version 2>/dev/null | tr -d '\r' | tail -n 1 || true)"
  if [ "$current_bl" = "$BETTERLEAKS_VERSION" ]; then
    return 0
  fi
  if [ "$(uname -s)-$(uname -m)" != "Linux-x86_64" ]; then
    printf 'Unsupported platform for betterleaks install: %s-%s\n' "$(uname -s)" "$(uname -m)" >&2
    return 1
  fi
  (
    tmp="$(mktemp -d)"
    trap 'rm -rf "$tmp"' EXIT
    curl -sSfL \
      "https://github.com/betterleaks/betterleaks/releases/download/v${BETTERLEAKS_VERSION}/betterleaks_${BETTERLEAKS_VERSION}_linux_x64.tar.gz" \
      -o "$tmp/betterleaks.tar.gz"
    printf '%s  %s\n' "$BETTERLEAKS_SHA256" "$tmp/betterleaks.tar.gz" | sha256sum -c -
    tar -xzf "$tmp/betterleaks.tar.gz" -C "$tmp" betterleaks
    install -m 0755 "$tmp/betterleaks" "$HOME/.local/bin/betterleaks"
  )
  hash -r
}

main() {
  [ -f "$CHECKS_YML" ] || { printf 'Missing %s\n' "$CHECKS_YML" >&2; return 1; }

  MIN_NODE_MAJOR="$(read_min_node_major)"
  require_match "node-version" "$MIN_NODE_MAJOR" "$INT_RE" "$CHECKS_YML"

  PNPM_MAJOR="$(read_pnpm_major)"
  require_match "pnpm version" "$PNPM_MAJOR" "$INT_RE" "$CHECKS_YML"

  BETTERLEAKS_VERSION="$(read_betterleaks_version)"
  require_match "betterleaks version" "$BETTERLEAKS_VERSION" "$SEMVER_RE" "$CHECKS_YML"

  BETTERLEAKS_SHA256="$(read_betterleaks_sha256)"
  require_match "betterleaks SHA256" "$BETTERLEAKS_SHA256" "$SHA256_RE" "$CHECKS_YML"

  mkdir -p "$HOME/.local/bin"

  exec 9>"$HOME/.local/.env-setup.lock"
  flock 9
  ensure_node_and_bashrc
  ensure_pnpm
  ensure_uv_tools
  ensure_betterleaks
  flock -u 9
  exec 9>&-

  hash -r
  cd "$REPO_ROOT"
  CI=true pnpm install --frozen-lockfile --ignore-scripts
  if [ -f .pre-commit-config.yaml ]; then
    pre-commit install --install-hooks
  fi
}

main "$@"
