#!/bin/bash
set -e

MODULES=(wms scm mes pos backup finance integrations)

echo "🔨 Building modules..."
for module in "${MODULES[@]}"; do
  dir="modules/${module}"
  if [ ! -f "${dir}/module.plugin.ts" ]; then
    echo "  ⚠ Skipping ${module} (no module.plugin.ts)"
    continue
  fi

  echo "  Building ${module}..."
  rm -rf "${dir}/dist"
  bundle_flags=(--bundle)
  external_flags=(
    --external:@dflow/core
    --external:@dflow/db
    --external:fastify
    --external:@prisma/client
    --external:@prisma/client/runtime/library
  )
  if [ "$module" = "finance" ]; then
    bundle_flags=()
    external_flags=()
  fi
  if [ "$module" = "pos" ]; then
    external_flags+=(--external:pdfmake)
  fi
  npx esbuild "${dir}/module.plugin.ts" "${dir}/manifest.ts" "${dir}/src/**/*.ts" \
    "${bundle_flags[@]}" \
    --platform=node \
    --format=cjs \
    --outdir="${dir}/dist" \
    --outbase="${dir}" \
    "${external_flags[@]}"
done

echo "✅ Modules built"
