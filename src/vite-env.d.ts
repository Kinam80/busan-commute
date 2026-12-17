/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string
  readonly VITE_ADSENSE_SLOT_INLINE?: string
  readonly VITE_ADSENSE_SLOT_ANCHOR?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
