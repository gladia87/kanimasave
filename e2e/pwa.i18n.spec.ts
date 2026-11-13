import { expect, test } from '@playwright/test';

test.describe('PWA · català', () => {
  test.use({ locale: 'ca-ES' });

  test('accés en català i canvi d’idioma amb botons grans', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ca');
    await expect(page.getByRole('button', { name: 'Entra' })).toBeVisible();
    await expect(page.getByText('Cada persona fa servir el seu usuari')).toBeVisible();

    await page.getByTestId('locale-es').click();
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'es');

    await page.reload();
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
    await page.getByTestId('locale-ca').click();
    await expect(page.getByRole('button', { name: 'Entra' })).toBeVisible();
  });
});
