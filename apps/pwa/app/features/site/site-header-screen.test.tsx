import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRoutesStub, useActionData } from 'react-router';
import { describe, expect, it } from 'vitest';

import { type SiteHeaderActionData, SiteHeaderScreen } from './site-header-screen';

const banner = { id: 'img-banner', altText: 'La salle', src: '/medias/img-banner/320' };
const logo = { id: 'img-logo', altText: 'Le logo', src: '/medias/img-logo/320' };
const library = [
  { id: 'img-banner', filename: 'a.png', altText: 'La salle', minRole: 'public', src: '/m/a/320' },
  { id: 'img-new', filename: 'b.png', altText: 'Le terrain', minRole: 'public', src: '/m/b/320' },
  { id: 'img-closed', filename: 'c.png', altText: 'Réservée', minRole: 'viewer', src: '/m/c/320' },
];

const saved = {
  title: 'Les Hoopers',
  headerColor: '#18181b',
  headerTextColor: null,
  headerImage: null,
  headerLogo: null,
};

/** Renders the screen and records the form data of each submission. */
function renderScreen(
  options: {
    values?: Partial<Parameters<typeof SiteHeaderScreen>[0]['values']>;
    answer?: SiteHeaderActionData;
  } = {},
) {
  const submissions: Record<string, string>[] = [];
  const Stub = createRoutesStub([
    {
      path: '/admin/entete',
      Component: () => {
        const answered = useActionData() as SiteHeaderActionData;
        return <SiteHeaderScreen values={{ ...saved, ...options.values }} result={answered} />;
      },
      action: async ({ request }) => {
        submissions.push(Object.fromEntries(await request.formData()) as Record<string, string>);
        return options.answer ?? null;
      },
    },
    {
      path: '/admin/medias',
      loader: () => ({ images: library, total: library.length, page: 1, pageSize: 24 }),
    },
  ]);
  render(<Stub initialEntries={['/admin/entete']} />);
  return submissions;
}

const preview = () => screen.getByRole('region', { name: 'Aperçu de l’en-tête' });
const header = () => preview().querySelector('header') as HTMLElement;
const colorField = () => screen.getByLabelText('Couleur de l’en-tête');
const textField = () => screen.getByLabelText('Couleur du texte', { exact: true });
const textPicker = () => screen.getByLabelText('Choisir la couleur du texte') as HTMLInputElement;
const picker = () => screen.getByLabelText('Choisir la couleur de l’en-tête') as HTMLInputElement;

describe('SiteHeaderScreen', () => {
  it('starts with the saved values, and a preview of them', () => {
    renderScreen({ values: { headerImage: banner, headerLogo: logo } });

    expect(screen.getByLabelText('Titre du site')).toHaveValue('Les Hoopers');
    expect(colorField()).toHaveValue('#18181b');
    expect(picker().value).toBe('#18181b');
    expect(within(preview()).getByText('Les Hoopers')).toBeInTheDocument();
    expect(header()).toHaveStyle({ backgroundColor: '#18181b', color: '#ffffff' });
    expect(preview().querySelector('[data-site-header-banner]')).toHaveAttribute(
      'src',
      '/medias/img-banner/320',
    );
    expect(within(screen.getByRole('group', { name: 'Logo' })).getByText('Le logo')).toBeVisible();
  });

  it('shows « Aucune image » for an empty slot, and no button to remove it', () => {
    renderScreen();

    for (const name of ['Image de fond', 'Logo']) {
      const group = screen.getByRole('group', { name });
      expect(within(group).getByText('Aucune image')).toBeInTheDocument();
      expect(within(group).queryByRole('button', { name: 'Aucune image' })).not.toBeInTheDocument();
    }
  });

  it('updates the preview and its text colour at once when the colour is typed', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.clear(colorField());
    await person.type(colorField(), '#ffee88');

    expect(header()).toHaveStyle({ backgroundColor: '#ffee88', color: '#000000' });
    expect(picker().value).toBe('#ffee88');
    expect(screen.queryByText(/Choisissez une couleur/)).not.toBeInTheDocument();
  });

  it('accepts the short form and capitals, and shows the colour in full', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.clear(colorField());
    await person.type(colorField(), '#FFF');

    expect(header()).toHaveStyle({ backgroundColor: '#ffffff', color: '#000000' });
    expect(picker().value).toBe('#ffffff');
  });

  it('updates the hexadecimal field when the picker changes', () => {
    renderScreen();

    // A colour input takes a value set from outside, as the browser does when one is picked.
    const input = picker();
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(input, '#0000ff');
    input.dispatchEvent(new Event('input', { bubbles: true }));

    expect(colorField()).toHaveValue('#0000ff');
    expect(header()).toHaveStyle({ backgroundColor: '#0000ff', color: '#ffffff' });
  });

  it('shows a message for a bad colour, keeps the preview, and does not send it', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();

    await person.clear(colorField());
    await person.type(colorField(), 'rouge');

    expect(
      screen.getByText('Choisissez une couleur au format #rrggbb, par exemple #18181b.'),
    ).toBeInTheDocument();
    expect(colorField()).toHaveAttribute('aria-invalid', 'true');
    expect(header()).toHaveStyle({ backgroundColor: '#18181b' });

    await person.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(submissions).toEqual([]);
  });

  it('shows the title of the preview as it will be saved, and a stand-in while it is empty', async () => {
    const person = userEvent.setup();
    renderScreen();

    await person.clear(screen.getByLabelText('Titre du site'));
    expect(within(preview()).getByText('Titre du site')).toBeInTheDocument();

    await person.type(screen.getByLabelText('Titre du site'), '  Les   Hoopers  ');
    expect(within(preview()).getByText('Les Hoopers')).toBeInTheDocument();
  });

  it('offers only public images, and shows the one that is chosen', async () => {
    const person = userEvent.setup();
    renderScreen();
    const group = screen.getByRole('group', { name: 'Image de fond' });

    await person.click(within(group).getByRole('button', { name: 'Choisir une image' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('button', { name: /Le terrain/ });
    expect(
      within(dialog).getByText('Cette image n’est pas visible par tout le monde.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        'Seules les images visibles par tout le monde peuvent être choisies.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Réservée/ })).toBeDisabled();

    await person.click(within(dialog).getByRole('button', { name: /Le terrain/ }));
    await person.click(within(dialog).getByRole('button', { name: 'Ajouter la sélection (1)' }));

    expect(preview().querySelector('[data-site-header-banner]')).toHaveAttribute('src', '/m/b/320');
    expect(within(group).getByText('Le terrain')).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: 'Changer l’image' })).toBeInTheDocument();
  });

  it('removes an image with « Aucune image »', async () => {
    const person = userEvent.setup();
    renderScreen({ values: { headerImage: banner, headerLogo: logo } });

    await person.click(
      within(screen.getByRole('group', { name: 'Image de fond' })).getByRole('button', {
        name: 'Aucune image',
      }),
    );

    expect(preview().querySelector('[data-site-header-banner]')).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Logo' })).getByText('Le logo')).toBeVisible();
  });

  it('sends the four values, an empty image as an empty text', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen({ values: { headerLogo: logo } });

    await person.clear(screen.getByLabelText('Titre du site'));
    await person.type(screen.getByLabelText('Titre du site'), 'Nouveau titre');
    await person.clear(colorField());
    await person.type(colorField(), '#ABC');
    await person.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(submissions).toEqual([
      {
        title: 'Nouveau titre',
        headerColor: '#ABC',
        headerTextColor: '',
        headerImageId: '',
        headerLogoId: 'img-logo',
      },
    ]);
  });

  it('sends the text colour that was typed', async () => {
    const person = userEvent.setup();
    const submissions = renderScreen();

    await person.type(textField(), '#FFEE00');
    await person.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(submissions[0]).toMatchObject({ headerTextColor: '#FFEE00' });
  });

  it('shows the answer as a status when it worked', async () => {
    const person = userEvent.setup();
    renderScreen({ answer: { ok: true, message: 'L’en-tête du site a été enregistré.' } });

    await person.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'L’en-tête du site a été enregistré.',
    );
  });

  it('shows a refusal as an alert, and keeps what was typed', async () => {
    const person = userEvent.setup();
    renderScreen({
      answer: { ok: false, message: 'Les informations saisies ne sont pas valides.' },
    });

    await person.clear(screen.getByLabelText('Titre du site'));
    await person.type(screen.getByLabelText('Titre du site'), 'Mon titre');
    await person.clear(colorField());
    await person.type(colorField(), '#123456');
    await person.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Les informations saisies ne sont pas valides.',
    );
    expect(screen.getByLabelText('Titre du site')).toHaveValue('Mon titre');
    expect(colorField()).toHaveValue('#123456');
  });

  describe('the text colour', () => {
    it('is automatic by default: empty field, no button, and the preview follows the colour', async () => {
      const person = userEvent.setup();
      renderScreen();

      expect(textField()).toHaveValue('');
      expect(textField()).toHaveAttribute('placeholder', 'Automatique');
      expect(screen.queryByRole('button', { name: 'Automatique' })).not.toBeInTheDocument();
      expect(screen.getByText(/Automatique : le texte est blanc/)).toBeInTheDocument();
      expect(header()).toHaveStyle({ color: '#ffffff' });

      await person.clear(colorField());
      await person.type(colorField(), '#ffee88');
      expect(header()).toHaveStyle({ color: '#000000' });
      expect(screen.getByText(/Automatique : le texte est noir/)).toBeInTheDocument();
    });

    it('starts from the colour that was chosen, and does not follow the background any more', async () => {
      const person = userEvent.setup();
      renderScreen({ values: { headerTextColor: '#ffee00' } });

      expect(textField()).toHaveValue('#ffee00');
      expect(textPicker().value).toBe('#ffee00');
      expect(header()).toHaveStyle({ color: '#ffee00' });

      await person.clear(colorField());
      await person.type(colorField(), '#ffffff');
      expect(header()).toHaveStyle({ color: '#ffee00' });
    });

    it('updates the preview and the picker when a colour is typed, short form and capitals included', async () => {
      const person = userEvent.setup();
      renderScreen();

      await person.type(textField(), '#F0A');

      expect(header()).toHaveStyle({ color: '#ff00aa' });
      expect(textPicker().value).toBe('#ff00aa');
    });

    it('updates the field when the picker changes', () => {
      renderScreen();

      const input = textPicker();
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, '#00ff00');
      input.dispatchEvent(new Event('input', { bubbles: true }));

      expect(textField()).toHaveValue('#00ff00');
      expect(header()).toHaveStyle({ color: '#00ff00' });
    });

    it('goes back to automatic with the button, and the preview follows the colour again', async () => {
      const person = userEvent.setup();
      renderScreen({ values: { headerTextColor: '#ff0000' } });

      await person.click(screen.getByRole('button', { name: 'Automatique' }));

      expect(textField()).toHaveValue('');
      expect(header()).toHaveStyle({ color: '#ffffff' });
      expect(screen.queryByRole('button', { name: 'Automatique' })).not.toBeInTheDocument();
    });

    it('shows a message for a bad colour, keeps the preview, and does not send it', async () => {
      const person = userEvent.setup();
      const submissions = renderScreen({ values: { headerTextColor: '#ffee00' } });

      // One character less than a colour: invalid, and the preview keeps the last valid one.
      await person.type(textField(), '{Backspace}');

      expect(
        screen.getByText('Choisissez une couleur de texte au format #rrggbb, par exemple #ffffff.'),
      ).toBeInTheDocument();
      expect(textField()).toHaveAttribute('aria-invalid', 'true');
      expect(header()).toHaveStyle({ color: '#ffee00' });

      await person.click(screen.getByRole('button', { name: 'Enregistrer' }));
      expect(submissions).toEqual([]);
    });

    it('warns about a low contrast with the ratio, and still lets it be saved', async () => {
      const person = userEvent.setup();
      const submissions = renderScreen();

      // Dark grey on the near-black of the header.
      await person.type(textField(), '#333333');

      expect(screen.getByRole('note')).toHaveTextContent(/Contraste faible \(1,\d:1\)/);
      expect(screen.getByRole('note')).toHaveTextContent('4,5:1 est recommandé');
      await person.click(screen.getByRole('button', { name: 'Enregistrer' }));
      expect(submissions[0]).toMatchObject({ headerTextColor: '#333333' });
    });

    it('does not warn when the contrast is enough, or when the colour is automatic', async () => {
      const person = userEvent.setup();
      renderScreen();
      expect(screen.queryByRole('note')).not.toBeInTheDocument();

      await person.type(textField(), '#ffffff');
      expect(screen.queryByRole('note')).not.toBeInTheDocument();
    });

    it('warns again when the background changes under a colour that was readable', async () => {
      const person = userEvent.setup();
      renderScreen({ values: { headerTextColor: '#ffffff' } });
      expect(screen.queryByRole('note')).not.toBeInTheDocument();

      await person.clear(colorField());
      await person.type(colorField(), '#ffee88');

      expect(screen.getByRole('note')).toHaveTextContent('Contraste faible');
    });
  });
});
