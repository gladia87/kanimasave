import { KTComponents, KTToast } from '@keenthemes/ktui';

/** Inicializa los componentes KTUI (`data-kt-*`) presentes en el DOM. */
export function initKt(): void {
  try {
    KTComponents.init();
  } catch {
    /* KTUI degradado: la operativa no depende de él */
  }
}

export function toast(
  message: string,
  variant: 'success' | 'error' | 'warning' | 'info' = 'info',
): void {
  try {
    KTToast.show({
      message,
      variant,
      position: 'top-end',
      duration: variant === 'error' ? 7000 : 3500,
      dismiss: true,
    } as never);
  } catch {
    console.info(message);
  }
}
