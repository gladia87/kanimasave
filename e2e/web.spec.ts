import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'KanimaSave2026!';

async function login(page: Page, user: string): Promise<void> {
  await page.goto('/auth/login');
  await page.fill('#username', user);
  await page.fill('#password', PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForURL((u) => !u.pathname.startsWith('/auth'));
}

test.describe('Panel web', () => {
  test('dashboard con escena 3D, KPIs y actividad en directo', async ({ page }) => {
    await login(page, 'coordinacion');
    await expect(page.getByText('Actividad en directo')).toBeVisible();
    await expect(page.getByTestId('scene-3d').locator('canvas')).toBeVisible();
    await expect(page.locator('.cnp-label').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Recinto ilustrativo')).toBeVisible(); // nunca se afirma GPS
  });

  test('selección 3D por raycasting abre la tarjeta del perro correcto', async ({ page }) => {
    await login(page, 'coordinacion');
    const canvas = page.getByTestId('scene-3d').locator('canvas');
    await expect(canvas).toBeVisible();
    // Perro en box (estático) tomado del estado real del backend.
    const centers = (await (await page.request.get('/api/v1/centers')).json()).data as {
      id: string;
      slug: string;
    }[];
    const hg = centers.find((c) => c.slug === 'hg')!;
    const scene = (await (await page.request.get(`/api/v1/centers/${hg.id}/scene`)).json()).data as {
      dogs: { id: string; name: string; sceneState: string; boxCode: string | null }[];
    };
    await page.waitForTimeout(1500);
    let target: { id: string; name: string; x: number; y: number } | null = null;
    const box = (await canvas.boundingBox())!;
    for (const d of scene.dogs.filter((x) => x.sceneState === 'IN_BOX')) {
      const p = await page.evaluate((id) => {
        const s = (
          window as unknown as {
            __kanimasaveScene?: { projectDog(id: string): { x: number; y: number } | null };
          }
        ).__kanimasaveScene;
        return s?.projectDog(id) ?? null;
      }, d.id);
      // Dentro del canvas y lejos de la tarjeta/controles superpuestos.
      if (p && p.x > 380 && p.x < box.width - 80 && p.y > 80 && p.y < box.height - 60) {
        target = { ...d, ...p };
        break;
      }
    }
    expect(target, 'algún perro en box visible en la vista').not.toBeNull();
    await canvas.click({ position: { x: target!.x, y: target!.y } });
    const card = page.getByTestId('dog-quick-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText(target!.name);
    await expect(card.locator('img')).toBeVisible(); // foto real (retrato demo) solo en ficha/tarjeta
  });

  test('lista diaria: iniciar y finalizar un paseo', async ({ page }) => {
    await login(page, 'coordinacion');
    await page.goto('/lista-diaria');
    const start = page.locator('[data-testid^="start-"]').first();
    await expect(start).toBeVisible();
    const dogId = (await start.getAttribute('data-testid'))!.replace('start-', '');
    await start.click();
    const confirm = page.locator('cnp-modal input[type=checkbox]');
    await page.waitForTimeout(800);
    if (await confirm.isVisible()) await confirm.check();
    await page.getByTestId('confirm-start').click();
    await expect(page.getByText(/Paseo iniciado/)).toBeVisible();
    // La misma fila pasa a ofrecer «Finalizar»: se cierra con necesidades registradas.
    const row = page.locator('tr', { has: page.locator(`a[href="/perros/${dogId}"]`) });
    await row.getByRole('button', { name: 'Finalizar' }).click();
    await page.getByRole('radiogroup').getByRole('button', { name: 'Sí' }).first().click();
    await page.getByTestId('confirm-complete').click();
    await expect(page.getByText(/Paseo finalizado/)).toBeVisible();
    await expect(row.getByRole('button', { name: 'Finalizar' })).toHaveCount(0);
  });

  test('fallback 2D accesible cuando WebGL no está disponible', async ({ browser }) => {
    const context = await browser.newContext({ baseURL: 'http://localhost:4210' });
    await context.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
        if (type === 'webgl' || type === 'webgl2') return null;
        return orig.call(this, type as '2d', ...(args as []));
      } as typeof orig;
    });
    const page = await context.newPage();
    await login(page, 'coordinacion');
    await expect(page.getByRole('region', { name: 'Plano 2D del recinto' })).toBeVisible();
    await expect(page.getByText('WebGL no disponible')).toBeVisible();
    await expect(page.getByRole('button', { name: /En paseo|En box/ }).first()).toBeVisible();
    await context.close();
  });

  test('voluntariado no ve manejo ni datos veterinarios', async ({ page }) => {
    await login(page, 'diego');
    await page.goto('/perros');
    await page.locator('table a').first().click();
    await page.getByRole('tab', { name: /Manejo/ }).click();
    await expect(page.getByText('solo son visibles para roles autorizados')).toBeVisible();
    await page.getByRole('tab', { name: /Resumen/ }).click();
    await expect(page.getByText('Información veterinaria restringida')).toBeVisible();
  });
});
