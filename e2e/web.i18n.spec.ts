import { expect, test } from '@playwright/test';

const PASSWORD = 'KanimaSave2026!';

test.describe('Panel web · català', () => {
  test.use({ locale: 'ca-ES' });

  test('detecta el català del navegador i tradueix la interfície i el títol', async ({ page }) => {
    await page.goto('/auth/login');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
    await expect(page.getByRole('heading', { name: 'Inicia la sessió' })).toBeVisible();
    await page.fill('#username', 'coordinacion');
    await page.fill('#password', PASSWORD);
    await page.click('button[type=submit]');
    await page.waitForURL((u) => !u.pathname.startsWith('/auth'));
    await expect(page.getByText('Activitat en directe')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Gossos' }).first()).toBeVisible();
    await expect(page).toHaveTitle(/Visió general/);
  });

  test('canvi d’idioma en calent i persistència', async ({ page }) => {
    await page.goto('/auth/login');
    await page.getByTestId('locale-select').selectOption('es');
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    await page.getByTestId('locale-select').selectOption('ca');
    await expect(page.getByRole('heading', { name: 'Inicia la sessió' })).toBeVisible();
  });

  test('l’informe CSV de l’API surt en l’idioma demanat', async ({ page }) => {
    await page.goto('/auth/login');
    await page.fill('#username', 'coordinacion');
    await page.fill('#password', PASSWORD);
    await page.click('button[type=submit]');
    await page.waitForURL((u) => !u.pathname.startsWith('/auth'));
    const centers = (await (await page.request.get('/api/v1/centers')).json()).data as {
      id: string;
    }[];
    const url = `/api/v1/reports/walks?centerId=${centers[0]!.id}&format=csv`;
    const ca = await (await page.request.get(`${url}&lang=ca`)).text();
    const es = await (await page.request.get(url)).text();
    expect(ca.split('\n')[0]).toContain('Passejos');
    expect(es.split('\n')[0]).toContain('Paseos');
  });
});
