#!/usr/bin/env bash
set -euo pipefail

ROOT="${1:-knowledge}"
fail=0

err() {
  printf 'ERROR: %s\n' "$*" >&2
  fail=1
}

has_type() {
  case "$1" in
    "产品总览"|"产品模块树"|"产品模块"|"数据模型"|"API 映射"|"架构设计"|"历史架构"|"决策记录"|"项目状态"|"执行计划"|"路线图")
      return 0
      ;;
    *)
      return 1
      ;;
  esac
}

is_reserved_md() {
  local file="$1"
  local base
  base="$(basename "$file")"
  [[ "$base" == "index.md" || "$base" == "log.md" ]]
}

frontmatter_type() {
  local file="$1"
  awk '
    NR == 1 && $0 != "---" { exit 2 }
    NR == 1 && $0 == "---" { in_fm = 1; next }
    in_fm && $0 == "---" { exit 0 }
    in_fm && $1 == "type:" {
      sub(/^type:[[:space:]]*/, "", $0)
      gsub(/^"|"$/, "", $0)
      print $0
    }
  ' "$file"
}

check_top_level() {
  local entry rel
  while IFS= read -r entry; do
    rel="${entry#"$ROOT"/}"
    case "$rel" in
      index.md|log.md|product|architecture|decisions|progress|scripts)
        ;;
      *)
        err "unexpected top-level knowledge entry: $rel"
        ;;
    esac
  done < <(find "$ROOT" -mindepth 1 -maxdepth 1 -print | sort)
}

check_root_index() {
  if [[ ! -f "$ROOT/index.md" ]]; then
    err "missing $ROOT/index.md"
    return
  fi
  if ! rg -q 'okf_version: "0\.1"|okf_version: '\''0\.1'\''|okf_version: 0\.1' "$ROOT/index.md"; then
    err "$ROOT/index.md missing okf_version 0.1"
  fi
}

check_frontmatter() {
  local file type
  while IFS= read -r file; do
    if is_reserved_md "$file"; then
      continue
    fi
    if [[ "$(sed -n '1p' "$file")" != "---" ]]; then
      err "$file missing YAML frontmatter"
      continue
    fi
    type="$(frontmatter_type "$file" || true)"
    if [[ -z "$type" ]]; then
      err "$file missing type in frontmatter"
      continue
    fi
    if ! has_type "$type"; then
      err "$file has non-canonical type: $type"
    fi
  done < <(find "$ROOT" -type f -name '*.md' | sort)
}

check_product_zero_code() {
  local target
  for target in "$ROOT/product/overview.md" "$ROOT/product/modules"; do
    [[ -e "$target" ]] || continue
    if rg -n '/api/|wb_[A-Za-z0-9_]*|WorkbenchLoginView|EntryShell|WorkspaceHome|components/' "$target" >/tmp/okf-product-zero-code.txt; then
      cat /tmp/okf-product-zero-code.txt >&2
      err "product layer contains code-level detail"
    fi
  done
}

check_module_reachability() {
  local tree module base bundle
  tree="$ROOT/product/module-tree.md"
  if [[ ! -f "$tree" ]]; then
    err "missing $tree"
    return
  fi
  while IFS= read -r module; do
    base="$(basename "$module")"
    bundle="/product/modules/$base"
    if ! rg -q --fixed-strings "$bundle" "$tree"; then
      err "$module is not reachable from product/module-tree.md"
    fi
    if ! rg -q '/product/overview\.md|/architecture/' "$module"; then
      err "$module does not link back to overview or architecture docs"
    fi
  done < <(find "$ROOT/product/modules" -type f -name '*.md' | sort)
}

check_deprecated_narrative() {
  local file
  while IFS= read -r file; do
    case "$file" in
      "$ROOT/log.md"|"$ROOT/decisions/"*|"$ROOT/product/modules/cleanup.md")
        continue
        ;;
    esac
    if rg -n '邀请成员 UI|邀请接受页|/api/cxin/|wb_workspace_invites|wb_workspaces\.project_id|旧 onboarding|workspace 一对一|workspace-project 一对一' "$file" | rg -v '废弃|已删除|不作为当前|历史|不在当前|迁移中' >/tmp/okf-deprecated-narrative.txt; then
      cat /tmp/okf-deprecated-narrative.txt >&2
      err "$file contains deprecated narrative outside an allowed context"
    fi
  done < <(find "$ROOT" -type f -name '*.md' | sort)
}

check_removed_paths() {
  local path
  for path in "$ROOT/status" "$ROOT/todos" "$ROOT/roadmap" \
    "$ROOT/architecture/workbench-product-feature-spec.md" \
    "$ROOT/architecture/workbench-product-feature-inventory.md"; do
    if [[ -e "$path" ]]; then
      err "removed path still exists: $path"
    fi
  done
}

check_progress_types() {
  local file type
  for file in "$ROOT/progress/current-status.md" "$ROOT/progress/execution-plan.md" "$ROOT/progress/roadmap.md"; do
    if [[ ! -f "$file" ]]; then
      err "missing progress file: $file"
      continue
    fi
    type="$(frontmatter_type "$file" || true)"
    case "$file:$type" in
      "$ROOT/progress/current-status.md:项目状态"|"$ROOT/progress/execution-plan.md:执行计划"|"$ROOT/progress/roadmap.md:路线图")
        ;;
      *)
        err "$file has wrong progress type: $type"
        ;;
    esac
  done
}

check_local_links() {
  local file link target
  while IFS= read -r file; do
    while IFS= read -r link; do
      target="${link%%#*}"
      target="${target%%\?*}"
      [[ -z "$target" ]] && continue
      case "$target" in
        /*.md)
          target="$ROOT$target"
          ;;
        *.md)
          target="$(dirname "$file")/$target"
          ;;
        *)
          continue
          ;;
      esac
      if [[ ! -f "$target" ]]; then
        err "$file links to missing local markdown file: $link"
      fi
    done < <(rg -o '\]\(([^)]+\.md[^)]*)\)' "$file" | sed -E 's/^.*\]\(([^)]+)\)$/\1/' || true)
  done < <(find "$ROOT" -type f -name '*.md' | sort)
}

check_phase0_final_state() {
  if [[ -f "$ROOT/progress/development-plans.md" ]] && rg -q 'Phase 0 知识库重构 \\| P0 \\| 开发中' "$ROOT/progress/development-plans.md"; then
    err "Phase 0 knowledge rebuild is still marked 开发中"
  fi
  if [[ -f "$ROOT/progress/execution-plan.md" ]] && rg -q '### P0：知识库重构' "$ROOT/progress/execution-plan.md" && rg -q -- '- \\[ \\] .*知识库重构|- \\[ \\] 决策：|- \\[ \\] 产品：|- \\[ \\] 架构：|- \\[ \\] 进度：|- \\[ \\] README：|- \\[ \\] 验证：' "$ROOT/progress/execution-plan.md"; then
    err "Phase 0 checklist still has unchecked rebuild items"
  fi
}

check_top_level
check_root_index
check_frontmatter
check_product_zero_code
check_module_reachability
check_deprecated_narrative
check_removed_paths
check_progress_types
check_local_links
check_phase0_final_state

if [[ "$fail" -ne 0 ]]; then
  printf 'OKF check failed\n' >&2
  exit 1
fi

printf 'OKF check passed\n'
