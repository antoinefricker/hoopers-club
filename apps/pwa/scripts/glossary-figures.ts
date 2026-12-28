/**
 * Recaptures figures 1 to 4 of the plays glossary (`documentation/plays-glossary.md`) from the
 * running app, and draws the numbered marks on them.
 *
 * Run it with `make plays-figures`, with the app running (`make dev`) and the demo content
 * seeded (`make db-seed`). It signs in with the first account of the seed (`SEED_ADMIN_EMAIL`
 * and `SEED_ADMIN_PASSWORD` from `.env`), opens the sample play « Horns : entrée et écran » in
 * edit mode and adds a second ball to it, held by Attaque 4, so that the figures show several
 * balls. Nothing is saved: the sample play is left as it is.
 *
 * The marks are found by their test ids and their labels, so a change to the editor that moves
 * or renames one of them makes this script fail loudly instead of leaving a figure silently out
 * of date. The numbers are the ones of the glossary.
 *
 * Figure 4 shows the variant list open, with the breadcrumb of the second variant on screen.
 */
import { fileURLToPath } from 'node:url';

import type { Locator, Page } from '@playwright/test';
import { chromium } from '@playwright/test';

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One numbered mark: a dashed box around `rect` (unless `noBox`) and a numbered disc. */
interface Mark {
  n: number;
  rect: Rect;
  /** Space between the element and its dashed box, in pixels. */
  pad?: number;
  /** Where the disc goes: a corner of the box, or the exact centre. */
  circle?: 'tl' | 'bl' | [number, number];
  noBox?: boolean;
}

const BASE_URL = process.env.FIGURES_URL ?? process.env.APP_URL ?? 'http://localhost:5173';
const SAMPLE_PLAY = 'Horns : entrée et écran';
const OUT_DIR = fileURLToPath(
  new URL('../../../documentation/assets/plays-editor/', import.meta.url),
);
const MARK_COLOUR = '#c81fd2';
const VIEWPORT_WIDTH = 1280;

const isLocal = (url: string) =>
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(url);

const union = (rects: Rect[]): Rect => {
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x, y, width: right - x, height: bottom - y };
};

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!isLocal(BASE_URL)) {
    throw new Error(
      `Refusing to sign in to ${BASE_URL}: the figures are captured from a local app.`,
    );
  }
  if (!email || !password) {
    throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are needed: see .env.example.');
  }

  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const context = await browser.newContext({
      // Tall, so that the whole drawing section is on screen; twice the pixels, for sharp figures.
      viewport: { width: VIEWPORT_WIDTH, height: 1600 },
      deviceScaleFactor: 2,
      locale: 'fr-FR',
      timezoneId: 'Europe/Paris',
    });
    // The court opens on the current step by default; the figures show every path, as the
    // glossary describes them.
    await context.addInitScript(() => {
      window.localStorage.setItem(
        'hoopers-club:plays:path-display:v1',
        JSON.stringify({ mode: 'all', handles: false }),
      );
    });
    const page = await context.newPage();
    await signIn(page, email, password);
    await openSample(page);
    await addSecondBall(page);
    await captureCourt(page);
    await backToStart(page);
    await captureTimeline(page);
    await captureOverview(page);
    await captureVariants(page);
    console.log(`Figures 1 to 4 written to ${OUT_DIR}`);
  } finally {
    await browser.close();
  }
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto(`${BASE_URL}/auth/connexion`);
  await page.getByRole('textbox', { name: 'Adresse email' }).fill(email);
  await page.getByRole('textbox', { name: 'Mot de passe' }).fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.waitForURL(/\/admin/);
}

async function openSample(page: Page) {
  await page.goto(`${BASE_URL}/admin/systemes`);
  await page.getByLabel('Rechercher par titre').fill(SAMPLE_PLAY);
  await page.locator('a', { hasText: SAMPLE_PLAY }).first().click();
  await page.waitForURL(/\/admin\/systemes\/[0-9a-f-]{36}/);
  // The edit page opens in edit mode already; click only if it did not.
  const toEdit = page.getByRole('button', { name: /Mode édition/ });
  if (await toEdit.isVisible()) await toEdit.click();
  await page.getByRole('button', { name: /Mode lecture/ }).waitFor();
}

const box = async (page: Page, selector: string): Promise<Rect> => {
  const rect = await page.locator(selector).first().boundingBox();
  if (rect === null) throw new Error(`Nothing on screen for ${selector}`);
  return rect;
};

const boxOf = async (locator: Locator, what: string): Promise<Rect> => {
  const rect = await locator.first().boundingBox();
  if (rect === null) throw new Error(`Nothing on screen for ${what}`);
  return rect;
};

const button = (page: Page, name: string | RegExp) =>
  boxOf(page.getByRole('button', { name }), String(name));

/** The sand panel that holds the court, which is wider than the floor drawn inside it. */
const sandPanel = (page: Page): Promise<Rect> =>
  page.evaluate(() => {
    let el = document.querySelector('[data-testid="court-floor"]');
    while (el?.parentElement) {
      const r = el.getBoundingClientRect();
      if (getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)' && r.width > 800) {
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      }
      el = el.parentElement;
    }
    throw new Error('The sand panel of the court is not on screen');
  });

/** A point on an SVG path, in page coordinates, at a fraction of its length. */
const pathPoint = (page: Page, selector: string, fraction = 0.5): Promise<Rect> =>
  page.evaluate(
    ({ selector, fraction }) => {
      const path = document.querySelector<SVGPathElement>(selector);
      if (path === null) throw new Error(`No path for ${selector}`);
      const p = path.getPointAtLength(path.getTotalLength() * fraction);
      const m = path.getScreenCTM();
      if (m === null) throw new Error(`No transform for ${selector}`);
      return {
        x: m.a * p.x + m.c * p.y + m.e,
        y: m.b * p.x + m.d * p.y + m.f,
        width: 0,
        height: 0,
      };
    },
    { selector, fraction },
  );

/** Draws the marks over the page; each call replaces the previous ones. */
const annotate = (page: Page, marks: Mark[]) =>
  page.evaluate(
    ({ marks, colour }) => {
      document.querySelectorAll('[data-figure-mark]').forEach((el) => el.remove());
      const place = (el: HTMLElement, style: Partial<CSSStyleDeclaration>) => {
        el.setAttribute('data-figure-mark', '');
        Object.assign(el.style, { position: 'absolute', pointerEvents: 'none' }, style);
        document.body.appendChild(el);
      };
      for (const { n, rect, pad = 6, circle = 'tl', noBox = false } of marks) {
        if (!noBox) {
          place(document.createElement('div'), {
            left: `${rect.x - pad}px`,
            top: `${rect.y - pad}px`,
            width: `${rect.width + 2 * pad}px`,
            height: `${rect.height + 2 * pad}px`,
            border: `2px dashed ${colour}`,
            borderRadius: '6px',
            boxSizing: 'border-box',
            zIndex: '99998',
          });
        }
        const [cx, cy] =
          typeof circle === 'string'
            ? [rect.x - pad, circle === 'bl' ? rect.y + rect.height + pad : rect.y - pad]
            : circle;
        const disc = document.createElement('div');
        disc.textContent = String(n);
        place(disc, {
          left: `${cx - 13}px`,
          top: `${cy - 13}px`,
          width: '26px',
          height: '26px',
          borderRadius: '50%',
          background: colour,
          color: '#fff',
          font: '700 13px system-ui, sans-serif',
          lineHeight: '22px',
          textAlign: 'center',
          border: '2px solid #fff',
          boxSizing: 'border-box',
          boxShadow: '0 1px 4px rgba(0, 0, 0, .35)',
          zIndex: '99999',
        });
      }
    },
    { marks, colour: MARK_COLOUR },
  );

const screenshot = (page: Page, name: string, clip: Rect) =>
  page.screenshot({ path: `${OUT_DIR}${name}`, fullPage: true, clip });

/** Clears the selection that a drag leaves behind, so that no row or token looks selected. */
async function deselect(page: Page) {
  await page.mouse.click(VIEWPORT_WIDTH - 180, 20);
  await page.keyboard.press('Escape');
}

/** Adds a second ball and drops it on Attaque 4 at t=0 and at the first step. Nothing is saved. */
async function addSecondBall(page: Page) {
  await page
    .getByRole('button', { name: /Ajouter/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Ajouter un ballon' }).click();
  await page.waitForTimeout(400);

  const dropOnAttaque4 = async () => {
    const ball = await boxOf(page.locator('[data-testid^="edit-token-ball-"]'), 'the new ball');
    const target = await box(page, '[data-testid="edit-token-o4"]');
    await page.mouse.move(ball.x + ball.width / 2, ball.y + ball.height / 2);
    await page.mouse.down();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(500);
  };
  await dropOnAttaque4();
  // A second keyframe at the first step, so that the ball has a possession bar.
  await page
    .getByRole('button', { name: /suivante/i })
    .first()
    .click();
  await page.waitForTimeout(600);
  await dropOnAttaque4();
}

/** Figure 3: the court, with the playhead on the first step so that the caption shows. */
async function captureCourt(page: Page) {
  const sand = await sandPanel(page);
  const marks: Mark[] = [];
  const at = (rect: Rect, dx: number, dy: number): [number, number] => [rect.x + dx, rect.y + dy];

  const offense = await box(page, '[data-testid="token"][data-player-id="o3"]');
  marks.push({ n: 27, rect: offense, noBox: true, circle: at(offense, -2, -4) });
  const defense = await box(page, '[data-testid="token"][data-player-id="x3"]');
  marks.push({ n: 28, rect: defense, noBox: true, circle: at(defense, 30, -10) });
  // Both balls: the first has no badge, the second shows its number.
  for (const ball of await page.locator('[data-testid="ball-token"]').all()) {
    const rect = await boxOf(ball, 'a ball');
    marks.push({
      n: 29,
      rect,
      noBox: true,
      circle: [rect.x + rect.width / 2 - 4, rect.y + rect.height + 14],
    });
  }
  const move = await pathPoint(page, '[data-testid="player-path"][data-player-id="x2"] path');
  marks.push({ n: 30, rect: move, noBox: true, circle: [move.x + 16, move.y - 4] });
  const dribble = await pathPoint(
    page,
    '[data-testid="player-path"][data-player-id="o1"] path',
    0.45,
  );
  marks.push({ n: 31, rect: dribble, noBox: true, circle: [dribble.x - 4, dribble.y - 22] });
  const flight = await pathPoint(page, '[data-testid="ball-path"][data-ball-id="ball"]');
  marks.push({ n: 32, rect: flight, noBox: true, circle: [flight.x + 18, flight.y + 4] });
  const screen = await box(page, '[data-testid="screen-mark"]');
  marks.push({
    n: 33,
    rect: screen,
    noBox: true,
    circle: [screen.x - 8, screen.y + screen.height + 8],
  });
  marks.push({
    n: 34,
    rect: await box(page, '[data-testid="step-caption"]'),
    pad: 4,
    circle: 'tl',
  });
  marks.push({ n: 8, rect: sand, noBox: true, circle: [sand.x + sand.width - 14, sand.y + 14] });

  await deselect(page);
  await annotate(page, marks);
  await screenshot(page, 'figure-3-court.png', {
    x: sand.x - 10,
    y: sand.y - 10,
    width: sand.width + 20,
    height: sand.height + 20,
  });
}

/** Back to t=0 with the time axis zoomed out, for the two figures that show the timeline. */
async function backToStart(page: Page) {
  await page
    .getByRole('button', { name: /précédente/i })
    .first()
    .click();
  await page.waitForTimeout(500);
  const zoomOut = page.getByRole('button', { name: 'Réduire l’échelle' });
  for (let i = 0; i < 4 && (await zoomOut.isEnabled()); i++) await zoomOut.click();
  await page.waitForTimeout(300);
  await annotate(page, []);
  await deselect(page);
}

/** Figure 2: the timeline. */
async function captureTimeline(page: Page) {
  const transport = await box(page, '[data-testid="transport-row"]');
  const scrollbar = await box(page, '[data-testid="timeline-scrollbar"]');
  const marks: Mark[] = [];
  const add = (n: number, rect: Rect, extra: Partial<Mark> = {}) =>
    marks.push({ n, rect, ...extra });

  add(11, await boxOf(page.locator('[data-testid="transport-row"] button'), 'the add menu'));
  add(12, await box(page, '[data-testid="scrubber-window"]'), { pad: 4 });
  const stepMark = await box(page, '[data-testid="step-mark"]');
  add(13, stepMark, { pad: 3, circle: [stepMark.x + stepMark.width / 2 + 12, stepMark.y - 14] });
  add(14, await box(page, '[data-testid="step-ruler"]'), { pad: 4 });
  add(15, await box(page, '[data-testid="step-bar-horns-step-screen"]'), { pad: 3 });
  const row = await box(page, '[data-testid="timeline-row-o3"]');
  add(16, row, { pad: 2, circle: [row.x - 9, row.y + row.height / 2] });
  add(17, await button(page, 'Réordonner Attaque 1'), { pad: 4 });
  add(18, await button(page, 'Masquer Attaque 1'), { pad: 4 });
  add(19, await button(page, 'Actions pour Attaque 1'), { pad: 4 });
  const keyframe = await box(
    page,
    '[data-testid="timeline-track-o1"] button[aria-label="Position à 4 s"]',
  );
  add(20, keyframe, { pad: 3, circle: [keyframe.x + keyframe.width / 2, keyframe.y - 12] });
  const possession = await box(
    page,
    '[data-testid="timeline-track-ball"] [data-testid^="possession-"]',
  );
  add(21, possession, { pad: 2, circle: [possession.x + possession.width - 40, possession.y - 4] });
  const flight = await box(page, '[data-testid="timeline-track-ball"] [data-testid^="flight-"]');
  add(22, flight, { pad: 2, circle: [flight.x + flight.width / 2, flight.y - 4] });
  const dribble = await box(page, '[data-testid="timeline-track-o1"] [data-testid^="dribble-"]');
  add(23, dribble, {
    pad: 2,
    circle: [dribble.x + dribble.width - 50, dribble.y + dribble.height + 4],
  });
  const screen = await box(page, '[data-testid^="screen-bar-"]');
  add(24, screen, { pad: 2, circle: [screen.x + screen.width / 2, screen.y - 6] });
  const playhead = await box(page, '[data-testid="timeline-playhead"]');
  add(25, playhead, {
    noBox: true,
    circle: [playhead.x + 2, playhead.y + playhead.height / 2 + 40],
  });
  add(26, scrollbar, { pad: 3 });

  await annotate(page, marks);
  const x = Math.max(0, transport.x - 24);
  const y = Math.max(0, transport.y - 30);
  await screenshot(page, 'figure-2-timeline.png', {
    x,
    y,
    width: VIEWPORT_WIDTH - x - 6,
    height: scrollbar.y + scrollbar.height + 30 - y,
  });
}

/** Figure 1: the drawing section, from its toolbar to the court. */
async function captureOverview(page: Page) {
  const heading = await boxOf(page.getByRole('region', { name: 'Dessin' }), 'the Dessin section');
  const sand = await sandPanel(page);
  const marks: Mark[] = [];
  const section = {
    x: heading.x,
    y: heading.y,
    width: sand.x + sand.width - heading.x,
    height: sand.y + sand.height - heading.y,
  };

  // The disc goes on the bottom-left corner: the top-left one is taken by mark 2.
  marks.push({
    n: 1,
    rect: section,
    pad: 8,
    circle: [section.x - 8, section.y + section.height + 8],
  });
  marks.push({ n: 2, rect: await button(page, /Mode lecture/), pad: 4 });
  // « Nouveau dessin » (mark 3) and « Vider » (mark 4) are gone: the reset now lives in the « … »
  // menu of the form header, outside this section. Marks 3 and 4 stay unused until the glossary is
  // updated.
  marks.push({ n: 5, rect: await button(page, /Variantes/), pad: 4 });
  const transportButtons = await page.locator('[data-testid="transport-row"] button').all();
  const four = await Promise.all(
    transportButtons.slice(0, 4).map((b) => boxOf(b, 'a transport button')),
  );
  marks.push({ n: 6, rect: union(four), pad: 6 });
  const transport = await box(page, '[data-testid="transport-row"]');
  const viewport = await box(page, '[data-testid="timeline-viewport"]');
  marks.push({ n: 7, rect: union([transport, viewport]), pad: 12, circle: 'bl' });
  marks.push({ n: 8, rect: sand, pad: 0, circle: [sand.x + 18, sand.y + 18] });
  // The button only exists while the drawing has a problem, and the sample has none: mark 9 is
  // drawn when there is a button to mark.
  const issues = page.getByRole('button', { name: /problème|anomalie/i });
  if ((await issues.count()) > 0) {
    marks.push({ n: 9, rect: await button(page, /problème|anomalie/i), pad: 4 });
  }
  const zoom = union([
    await button(page, 'Réduire l’échelle'),
    await button(page, 'Agrandir l’échelle'),
  ]);
  marks.push({ n: 10, rect: zoom, pad: 4 });

  await annotate(page, marks);
  await screenshot(page, 'figure-1-overview.png', {
    x: heading.x - 28,
    y: heading.y - 34,
    width: sand.x + sand.width - heading.x + 60,
    height: sand.y + sand.height - heading.y + 80,
  });
}

/**
 * Figure 4: the variant list, open under its button, and the breadcrumb beside it. The second
 * variant is picked first so that the breadcrumb has two names, then the list is opened again.
 */
async function captureVariants(page: Page) {
  const trigger = page.getByRole('button', { name: 'Variantes', exact: true });
  await trigger.click();
  const tree = page.getByRole('navigation', { name: 'Variantes du système' });
  await tree.waitFor();
  const variantName = (await tree.locator('li li > div > button').first().innerText()).trim();
  await tree.getByRole('button', { name: variantName, exact: true }).click();
  await tree.waitFor({ state: 'hidden' });
  await trigger.click();
  await tree.waitFor();
  await page.waitForTimeout(400);

  const marks: Mark[] = [];
  const popover = await box(page, '[data-slot="popover-content"]');
  const rows = tree.locator('li > div');
  const baseRow = await boxOf(rows.nth(0), 'the base row');
  const variantRow = await boxOf(rows.nth(1), 'the variant row');
  const fork = await button(page, `Bifurquer à partir de ${variantName}`);
  const remove = await button(page, `Supprimer ${variantName}`);
  const crumbs = await boxOf(
    page.getByRole('navigation', { name: 'Variante affichée' }),
    'the breadcrumb',
  );
  const trigger2 = await boxOf(trigger, 'the variants button');

  marks.push({ n: 5, rect: trigger2, pad: 4, circle: [trigger2.x - 4, trigger2.y + 4] });
  marks.push({ n: 42, rect: crumbs, pad: 4, circle: [crumbs.x + crumbs.width + 4, crumbs.y - 4] });
  marks.push({ n: 35, rect: popover, pad: 0 });
  marks.push({
    n: 36,
    rect: baseRow,
    pad: 2,
    noBox: true,
    circle: [baseRow.x - 9, baseRow.y + baseRow.height / 2],
  });
  marks.push({
    n: 37,
    rect: variantRow,
    pad: 2,
    noBox: true,
    circle: [variantRow.x - 9, variantRow.y + variantRow.height / 2],
  });
  marks.push({ n: 38, rect: fork, pad: 3, circle: [fork.x - 18, fork.y + fork.height / 2] });
  marks.push({
    n: 39,
    rect: remove,
    pad: 3,
    circle: [remove.x + remove.width / 2, remove.y + remove.height + 12],
  });

  await annotate(page, marks);
  const x = Math.max(0, trigger2.x - 40);
  const y = Math.max(0, trigger2.y - 30);
  await screenshot(page, 'figure-4-variants.png', {
    x,
    y,
    width: popover.x + popover.width + 40 - x,
    height: popover.y + popover.height + 40 - y,
  });
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
