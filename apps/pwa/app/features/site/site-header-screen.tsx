import {
  contrastRatio,
  headerTextColorOf,
  isReadableOn,
  MIN_TEXT_CONTRAST,
  normalizeHexColor,
} from '@hoopers-club/core/site/rules';
import { headerColorSchema, headerTextColorSchema } from '@hoopers-club/core/site/schemas';
import { type FormEvent, type ReactElement, useId, useState } from 'react';
import { Form } from 'react-router';

import { Button } from '~/components/ui/button';
import { Callout } from '~/components/ui/callout';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { useActionToast } from '~/hooks/use-action-toast';

import { ImagePicker, type PickedImage } from '../layouts/image-picker';
import { SiteHeader } from './site-header';

/** What an action answers: a message to show, as a success or as an error. */
export type SiteHeaderActionData = { ok: boolean; message: string } | undefined;

type SiteHeaderScreenProps = {
  values: {
    title: string;
    headerColor: string;
    /** The text colour that was chosen, or null when it follows the colour. */
    headerTextColor: string | null;
    headerImage: PickedImage | null;
    headerLogo: PickedImage | null;
  };
  result: SiteHeaderActionData;
};

/** The image of one slot (banner or logo): what it shows, and the buttons to change or remove it. */
function ImageField({
  name,
  legend,
  image,
  onChange,
}: {
  name: string;
  legend: string;
  image: PickedImage | null;
  onChange(image: PickedImage | null): void;
}): ReactElement {
  return (
    <div className="grid min-w-0 content-start gap-2" role="group" aria-label={legend}>
      <span className="text-sm font-medium">{legend}</span>
      <input type="hidden" name={name} value={image?.id ?? ''} />
      {image ? (
        <div className="flex items-center gap-3">
          <img
            src={image.src}
            alt=""
            width={96}
            height={72}
            className="aspect-4/3 w-24 rounded-md bg-muted object-cover"
          />
          <span className="text-sm">{image.altText}</span>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Aucune image</p>
      )}
      <div className="flex gap-2">
        <ImagePicker
          publicOnly
          label={image ? 'Changer l’image' : 'Choisir une image'}
          blockMinRole="public"
          takenIds={[]}
          room={1}
          onPick={(picked) => onChange(picked[0] ?? null)}
        />
        {image && (
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(null)}>
            Aucune image
          </Button>
        )}
      </div>
    </div>
  );
}

export function SiteHeaderScreen({ values, result }: SiteHeaderScreenProps): ReactElement {
  useActionToast(result);
  const ids = useId();
  const [title, setTitle] = useState(values.title);
  // What is typed in the hexadecimal field; the picker and the preview follow it while it is valid.
  const [colorText, setColorText] = useState(values.headerColor);
  // What is typed for the text colour; empty means the automatic one.
  const [textColorText, setTextColorText] = useState(values.headerTextColor ?? '');
  const [banner, setBanner] = useState(values.headerImage);
  const [logo, setLogo] = useState(values.headerLogo);

  const parsed = headerColorSchema.safeParse(colorText);
  const color = parsed.success ? parsed.data : null;
  // The preview keeps the last valid colour while the field is being typed.
  const [shownColor, setShownColor] = useState(values.headerColor);
  if (color !== null && color !== shownColor) setShownColor(color);
  const colorError = parsed.success
    ? null
    : (parsed.error.issues[0]?.message ?? 'Couleur invalide.');

  const automaticText = textColorText.trim() === '';
  const parsedText = automaticText ? null : headerTextColorSchema.safeParse(textColorText);
  const customText = parsedText?.success ? parsedText.data : null;
  const textColorError =
    parsedText && !parsedText.success
      ? (parsedText.error.issues[0]?.message ?? 'Couleur invalide.')
      : null;
  // The preview keeps the last valid text colour while the field is being typed.
  const [shownText, setShownText] = useState<string | null>(values.headerTextColor);
  if (!textColorError && customText !== shownText) setShownText(customText);
  const shownTextColor = headerTextColorOf(shownColor, shownText);
  // A chosen colour is never refused, but a hard one to read is told.
  const lowContrast = shownText !== null && !isReadableOn(shownText, shownColor);

  function submit(event: FormEvent<HTMLFormElement>) {
    // An invalid colour is not sent: the message next to the field says why.
    if (color === null || textColorError !== null) event.preventDefault();
  }

  return (
    <div className="grid gap-6">
      <h1 className="text-3xl font-bold">Bannière</h1>

      <Callout
        role="region"
        aria-label="Aperçu de l’en-tête"
        title={<h2 className="text-xl font-semibold">Aperçu</h2>}
      >
        <div className="overflow-hidden rounded-md border">
          <SiteHeader
            title={title.trim() === '' ? 'Titre du site' : title.trim().replace(/\s+/g, ' ')}
            color={shownColor}
            textColor={shownTextColor}
            bannerSrc={banner?.src ?? null}
            logoSrc={logo?.src ?? null}
          />
        </div>
      </Callout>

      <Callout>
        <Form method="post" className="grid gap-6" onSubmit={submit} noValidate>
          <div className="grid gap-2">
            <Label htmlFor={`${ids}-title`}>Titre du site</Label>
            <Input
              id={`${ids}-title`}
              name="title"
              value={title}
              maxLength={80}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div className="grid min-w-0 content-start gap-2">
              <Label htmlFor={`${ids}-color-text`}>Couleur de l’en-tête</Label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Choisir la couleur de l’en-tête"
                  value={shownColor}
                  className="h-9 w-14 cursor-pointer rounded-md border bg-transparent p-1"
                  onChange={(event) => setColorText(normalizeHexColor(event.target.value) ?? '')}
                />
                <Input
                  id={`${ids}-color-text`}
                  name="headerColor"
                  value={colorText}
                  className="w-36 font-mono"
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={colorError !== null}
                  aria-describedby={colorError ? `${ids}-color-error` : undefined}
                  onChange={(event) => setColorText(event.target.value)}
                />
              </div>
              {colorError && (
                <p id={`${ids}-color-error`} className="text-sm text-destructive">
                  {colorError}
                </p>
              )}
            </div>

            <div className="grid min-w-0 content-start gap-2">
              <Label htmlFor={`${ids}-text-color`}>Couleur du texte</Label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  aria-label="Choisir la couleur du texte"
                  value={shownTextColor}
                  className="h-9 w-14 cursor-pointer rounded-md border bg-transparent p-1"
                  onChange={(event) =>
                    setTextColorText(normalizeHexColor(event.target.value) ?? '')
                  }
                />
                <Input
                  id={`${ids}-text-color`}
                  name="headerTextColor"
                  value={textColorText}
                  placeholder="Automatique"
                  className="w-36 font-mono"
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={textColorError !== null}
                  aria-describedby={`${ids}-text-color-help`}
                  onChange={(event) => setTextColorText(event.target.value)}
                />
                {!automaticText && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setTextColorText('')}
                  >
                    Automatique
                  </Button>
                )}
              </div>
              <p id={`${ids}-text-color-help`} className="text-sm text-muted-foreground">
                {automaticText
                  ? `Automatique : le texte est ${shownTextColor === '#ffffff' ? 'blanc' : 'noir'}, le plus lisible sur la couleur de l’en-tête.`
                  : 'Laissez vide pour un texte blanc ou noir choisi automatiquement.'}
              </p>
              {textColorError && <p className="text-sm text-destructive">{textColorError}</p>}
              {lowContrast && !textColorError && (
                <p role="note" className="text-sm text-amber-700 dark:text-amber-400">
                  Contraste faible (
                  {contrastRatio(shownTextColor, shownColor).toFixed(1).replace('.', ',')}
                  :1) : ce texte risque d’être difficile à lire. Un contraste d’au moins{' '}
                  {String(MIN_TEXT_CONTRAST).replace('.', ',')}:1 est recommandé.
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <ImageField
              name="headerImageId"
              legend="Image de fond"
              image={banner}
              onChange={setBanner}
            />
            <ImageField name="headerLogoId" legend="Logo" image={logo} onChange={setLogo} />
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="accent">
              Enregistrer
            </Button>
          </div>
        </Form>
      </Callout>
    </div>
  );
}
