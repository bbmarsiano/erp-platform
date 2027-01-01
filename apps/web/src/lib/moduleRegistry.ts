import type { ModuleManifest } from '@dflow/core'

class ModuleRegistry {
  private readonly registry = new Map<string, ModuleManifest>()

  registerModule(manifest: ModuleManifest): void {
    this.registry.set(manifest.id, manifest)
  }

  getModules(): ModuleManifest[] {
    return Array.from(this.registry.values())
  }
}

export const moduleRegistry = new ModuleRegistry()

export const registerModule = (manifest: ModuleManifest) => {
  moduleRegistry.registerModule(manifest)
}
