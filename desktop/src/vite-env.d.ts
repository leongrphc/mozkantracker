/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** iOS CI derlemesinin numarası (ios.yml → github.run_number). */
  readonly VITE_IOS_BUILD?: string;
}
