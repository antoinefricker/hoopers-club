import type { Role } from '@hoopers-club/core/access/types';
import type { BlockTypeRuleSummary, ContentType } from '@hoopers-club/core/layouts/types';
import { Trash2 } from 'lucide-react';
import { Form } from 'react-router';

import { Alert, AlertDescription } from '~/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '~/components/ui/alert-dialog';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { Label } from '~/components/ui/label';
import { NativeSelect } from '~/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';

import { ROLE_LABELS } from '../access/roles';

/** What an action answers: a message to show, as a success or as an error. */
export type BlockTypesActionData = { ok: boolean; message: string } | undefined;

const CONTENT_TYPE_LABELS: Record<ContentType, string> = {
  page: 'Pages',
  post: 'Articles',
};

/** The roles a rule can ask for, besides "every editor" (the empty value). */
const ROLES_TO_ADD: Role[] = ['manager', 'admin'];

type BlockTypesScreenProps = {
  rules: BlockTypeRuleSummary[];
  /** The block types the server knows, for the form that adds a rule. */
  blockTypes: { type: string; label: string }[];
  scopes: { id: string; label: string }[];
  result: BlockTypesActionData;
};

export function BlockTypesScreen({ rules, blockTypes, scopes, result }: BlockTypesScreenProps) {
  return (
    <div className="grid gap-8">
      <div>
        <h1 className="text-3xl font-bold">Types de blocs</h1>
        <p className="mt-2 text-muted-foreground">
          Une règle autorise un type de bloc dans un type de contenu, pour tous les périmètres ou
          pour un seul, et peut le réserver à un rôle. Les règles ne font qu’ajouter des droits :
          supprimer une règle ne supprime aucun bloc existant, mais plus personne ne peut en ajouter
          de ce type.
        </p>
      </div>

      {result && (
        <Alert
          variant={result.ok ? 'default' : 'destructive'}
          role={result.ok ? 'status' : 'alert'}
        >
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}

      {(Object.keys(CONTENT_TYPE_LABELS) as ContentType[]).map((contentType) => (
        <ContentTypeSection
          key={contentType}
          contentType={contentType}
          rules={rules.filter((rule) => rule.contentType === contentType)}
          blockTypes={blockTypes}
          scopes={scopes}
        />
      ))}
    </div>
  );
}

function ContentTypeSection({
  contentType,
  rules,
  blockTypes,
  scopes,
}: {
  contentType: ContentType;
  rules: BlockTypeRuleSummary[];
  blockTypes: BlockTypesScreenProps['blockTypes'];
  scopes: BlockTypesScreenProps['scopes'];
}) {
  const title = CONTENT_TYPE_LABELS[contentType];
  const heading = `rules-${contentType}`;

  return (
    <section className="grid gap-4" aria-labelledby={heading}>
      <h2 id={heading} className="text-xl font-semibold">
        {title}
      </h2>

      {rules.length === 0 ? (
        <p>Aucune règle : personne ne peut ajouter de bloc à ce type de contenu.</p>
      ) : (
        <Table aria-label={`Règles des blocs : ${title}`}>
          <TableHeader>
            <TableRow>
              <TableHead>Type de bloc</TableHead>
              <TableHead className="w-[180px]">Périmètre</TableHead>
              <TableHead className="w-[180px]">Pour l’ajouter</TableHead>
              <TableHead className="w-px text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.map((rule) => (
              <RuleRow key={rule.id} rule={rule} />
            ))}
          </TableBody>
        </Table>
      )}

      <Form method="post" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="intent" value="create" />
        <input type="hidden" name="contentType" value={contentType} />
        <div className="grid gap-2">
          <Label htmlFor={`${heading}-type`}>Type de bloc</Label>
          <NativeSelect id={`${heading}-type`} name="blockType" required>
            {blockTypes.map((blockType) => (
              <option key={blockType.type} value={blockType.type}>
                {blockType.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${heading}-scope`}>Périmètre</Label>
          <NativeSelect id={`${heading}-scope`} name="scopeId">
            <option value="">Tous les périmètres</option>
            {scopes.map((scope) => (
              <option key={scope.id} value={scope.id}>
                {scope.label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${heading}-role`}>Pour l’ajouter</Label>
          <NativeSelect id={`${heading}-role`} name="minRoleToAdd">
            <option value="">Tous les éditeurs</option>
            {ROLES_TO_ADD.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]} et plus
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="accent">
          Ajouter la règle
        </Button>
      </Form>
    </section>
  );
}

function RuleRow({ rule }: { rule: BlockTypeRuleSummary }) {
  const scope =
    rule.scopeId === null ? 'Tous les périmètres' : (rule.scopeLabel ?? 'Périmètre supprimé');
  const role =
    rule.minRoleToAdd === null ? 'Tous les éditeurs' : `${ROLE_LABELS[rule.minRoleToAdd]} et plus`;

  return (
    <TableRow>
      <TableCell className="font-medium">
        {rule.label}
        {!rule.registered && (
          <Badge variant="outline" className="ml-2">
            Type inconnu
          </Badge>
        )}
      </TableCell>
      <TableCell>{scope}</TableCell>
      <TableCell>{role}</TableCell>
      <TableCell className="w-px text-right">
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="destructive"
              size="icon-sm"
              title="Supprimer"
              aria-label={`Supprimer la règle ${rule.label}, ${scope}`}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <Form method="post">
              <input type="hidden" name="intent" value="delete" />
              <input type="hidden" name="id" value={rule.id} />
              <AlertDialogHeader>
                <AlertDialogTitle>Supprimer cette règle ?</AlertDialogTitle>
                <AlertDialogDescription>
                  Les blocs « {rule.label} » déjà présents restent en place et modifiables. Si
                  aucune autre règle ne l’autorise, plus personne ne pourra en ajouter.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="mt-4">
                <AlertDialogCancel type="button">Annuler</AlertDialogCancel>
                <AlertDialogAction asChild>
                  <Button type="submit" variant="destructive">
                    Supprimer la règle
                  </Button>
                </AlertDialogAction>
              </AlertDialogFooter>
            </Form>
          </AlertDialogContent>
        </AlertDialog>
      </TableCell>
    </TableRow>
  );
}
