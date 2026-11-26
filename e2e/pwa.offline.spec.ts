import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'KanimaSave2026!';

/** Ionic conserva páginas de pestañas ocultas en el DOM: se usa la cabecera visible. */
const status = (page: Page) => page.getByTestId('sync-status').filter({ visible: true }).first();

async function login(page: Page, user: string): Promise<void> {
  await page.goto('/login');
  await page.locator('ion-input[name="u"] input').fill(user);
  await page.locator('ion-input[name="p"] input').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function startFirstDog(page: Page): Promise<string> {
  const btn = page.locator('[data-testid^="start-"]').filter({ visible: true }).first();
  await expect(btn).toBeVisible();
  const testId = (await btn.getAttribute('data-testid'))!;
  await btn.click();
  const confirm = page.locator('ion-modal ion-checkbox');
  if (await confirm.count()) await confirm.first().click();
  await page.getByTestId('confirm-start').click();
  await expect(page).toHaveURL(/\/tabs\/activos/);
  return testId.replace('start-', '');
}

test.describe('PWA offline-first', () => {
  test('enrolar tablet, paseo sin conexión y sincronización sin duplicados', async ({ page, context }) => {
    // 1) Coordinación registra la tablet
    await login(page, 'coordinacion');
    await expect(page.getByText('Registrar esta tablet')).toBeVisible();
    await page.locator('ion-input[name="dl"] input').fill('Tablet E2E');
    await page.getByRole('button', { name: 'Registrar tablet' }).click();
    await expect(page).toHaveURL(/\/tabs\/lista/);
    await page.locator('ion-button.user-btn').click(); // cerrar sesión (cambio de turno)
    await expect(page).toHaveURL(/\/login/);

    // 2) Voluntaria inicia sesión (requiere conexión) y descarga el catálogo
    await login(page, 'marta');
    await expect(page).toHaveURL(/\/tabs\/lista/);
    await expect(status(page)).toContainText(/Sincronizado|Pendiente/);

    // En desarrollo no hay service worker: se cargan las pestañas antes de cortar la red
    // (en producción ngsw precachea todos los chunks).
    for (const tab of ['activos', 'mapa', 'incidencias', 'lista']) {
      await page.locator(`ion-tab-button[tab="${tab}"]`).click();
      await page.waitForTimeout(400);
    }

    // 3) Sin conexión: inicia y finaliza un paseo
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(status(page)).toContainText('Sin conexión', { timeout: 20_000 });
    await page.locator('ion-tab-button[tab="lista"]').click();
    await startFirstDog(page);
    await expect(page.getByText('Pendiente de enviar').first()).toBeVisible();
    await page.getByTestId('finish-walk').filter({ visible: true }).first().click();
    await page.getByTestId('confirm-finish').click();
    await expect(status(page)).toContainText(/Sin conexión/);
    await expect(status(page)).toContainText(/2/);

    // 4) Reconexión: la cola se envía en orden causal y queda sincronizado
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    // La sincronización ya no es una pestaña: se abre desde el indicador de la cabecera.
    await status(page).click();
    await expect(page).toHaveURL(/\/tabs\/sync/);
    await page.getByTestId('sync-now').filter({ visible: true }).click();
    await expect(status(page)).toContainText('Sincronizado', { timeout: 30_000 });
    await expect(page.getByText('No hay operaciones pendientes.')).toBeVisible();

    // 5) Reenviar no duplica (la API responde DUPLICATE por idempotencia; ver tests de API)
    await page.getByTestId('sync-now').filter({ visible: true }).click();
    await expect(status(page)).toContainText('Sincronizado');
  });
});
