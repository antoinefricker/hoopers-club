import { describe, expect, it } from 'vitest';

import type { Actor, Assignment, Role } from '../access/types';
import {
  canChangeImageVisibility,
  canDeleteImage,
  canEditImage,
  canUploadImage,
  canViewImage,
  filterableRoles,
  type ImageSubject,
  manageableScopes,
  type MediaDenialReason,
  uploadableScopes,
} from './rules';

const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';

const person = (userId: string, ...assignments: Assignment[]): Actor => ({ userId, assignments });
const on = (role: Assignment['role'], scopeId: string | null = null): Assignment => ({
  role,
  scopeId,
});

const admin = person('admin', on('admin'));
const globalManager = person('gm', on('manager'));
const managerS1 = person('ms1', on('manager', S1));
const globalEditor = person('ge', on('editor'));
const editorS1 = person('es1', on('editor', S1));
const editorS2 = person('es2', on('editor', S2));
const member = person('member', on('member'));
const viewer = person('viewer');

const refused = (reason: MediaDenialReason) => ({ allowed: false, reason });
const allowed = { allowed: true };

const image = (overrides: Partial<ImageSubject> = {}): ImageSubject => ({
  minRole: 'viewer',
  scopeId: null,
  createdBy: 'someone-else',
  ...overrides,
});

describe('canUploadImage', () => {
  it.each<[string, Actor, string | null, ReturnType<typeof refused> | typeof allowed]>([
    ['a global editor with no scope', globalEditor, null, allowed],
    ['a global editor on any scope', globalEditor, S1, allowed],
    ['a global manager with no scope', globalManager, null, allowed],
    ['an admin with no scope', admin, null, allowed],
    ['a scoped editor on their scope', editorS1, S1, allowed],
    ['a scoped manager on their scope', managerS1, S1, allowed],
    ['a scoped editor with no scope', editorS1, null, refused('out_of_scope')],
    ['a scoped editor on another scope', editorS1, S2, refused('out_of_scope')],
    ['a member', member, null, refused('insufficient_role')],
    ['a member on a scope', member, S1, refused('insufficient_role')],
    ['a viewer', viewer, null, refused('insufficient_role')],
  ])('%s', (_label, actor, scopeId, expected) => {
    expect(canUploadImage(actor, scopeId)).toEqual(expected);
  });
});

describe('canViewImage', () => {
  it('shows a visitor only the public images', () => {
    expect(canViewImage(null, image({ minRole: 'public' }))).toBe(true);
    expect(canViewImage(null, image({ minRole: 'viewer' }))).toBe(false);
  });

  it('shows a signed-in user the images for viewers, the default', () => {
    expect(canViewImage(viewer, image())).toBe(true);
  });

  it('hides an editor-only image from a viewer and a member', () => {
    expect(canViewImage(viewer, image({ minRole: 'editor' }))).toBe(false);
    expect(canViewImage(member, image({ minRole: 'editor' }))).toBe(false);
  });

  it('shows an editor-only image on scope S1 to an editor on S1 and not on another scope', () => {
    const restricted = image({ minRole: 'editor', scopeId: S1 });

    expect(canViewImage(editorS1, restricted)).toBe(true);
    expect(canViewImage(editorS2, restricted)).toBe(false);
  });

  it('shows an editor-only image on a scope to a global editor', () => {
    expect(canViewImage(globalEditor, image({ minRole: 'editor', scopeId: S1 }))).toBe(true);
  });

  it('does not let a scoped editor see an editor-only image that has no scope', () => {
    expect(canViewImage(editorS1, image({ minRole: 'editor', scopeId: null }))).toBe(false);
  });

  it('shows every image to an admin', () => {
    for (const minRole of ['public', 'viewer', 'member', 'editor', 'manager', 'admin'] as Role[]) {
      expect(canViewImage(admin, image({ minRole, scopeId: S2 }))).toBe(true);
    }
  });
});

describe('canEditImage', () => {
  it.each<[string, Actor, ImageSubject, ReturnType<typeof refused> | typeof allowed]>([
    ['an editor on the scope of the image', editorS1, image({ scopeId: S1 }), allowed],
    ['a global editor on an image with no scope', globalEditor, image(), allowed],
    ['an editor on another scope', editorS1, image({ scopeId: S2 }), refused('out_of_scope')],
    ['a scoped editor on an image with no scope', editorS1, image(), refused('out_of_scope')],
    ['a member', member, image(), refused('insufficient_role')],
    ['a viewer', viewer, image(), refused('insufficient_role')],
  ])('%s', (_label, actor, subject, expected) => {
    expect(canEditImage(actor, subject)).toEqual(expected);
  });
});

describe('canDeleteImage', () => {
  it.each<[string, Actor, ImageSubject, ReturnType<typeof refused> | typeof allowed]>([
    [
      'an editor deleting their own image',
      editorS1,
      image({ scopeId: S1, createdBy: 'es1' }),
      allowed,
    ],
    [
      'an editor deleting another editor image',
      editorS1,
      image({ scopeId: S1, createdBy: 'es2' }),
      refused('not_uploader'),
    ],
    [
      'an editor deleting their own image after moving out of its scope',
      editorS2,
      image({ scopeId: S1, createdBy: 'es2' }),
      refused('out_of_scope'),
    ],
    [
      'a scoped manager in their scope',
      managerS1,
      image({ scopeId: S1, createdBy: 'es2' }),
      allowed,
    ],
    [
      'a scoped manager outside their scope',
      managerS1,
      image({ scopeId: S2, createdBy: 'es2' }),
      refused('out_of_scope'),
    ],
    ['a global manager anywhere', globalManager, image({ scopeId: S2 }), allowed],
    ['an admin anywhere', admin, image({ scopeId: S1 }), allowed],
    [
      'a member who uploaded it before being demoted',
      member,
      image({ createdBy: 'member' }),
      refused('insufficient_role'),
    ],
    ['a viewer', viewer, image(), refused('insufficient_role')],
  ])('%s', (_label, actor, subject, expected) => {
    expect(canDeleteImage(actor, subject)).toEqual(expected);
  });
});

describe('canChangeImageVisibility', () => {
  const subject = image({ scopeId: S1, minRole: 'viewer' });

  it.each<
    [
      string,
      Actor,
      ImageSubject,
      { minRole: Role; scopeId: string | null },
      ReturnType<typeof refused> | typeof allowed,
    ]
  >([
    [
      'a manager of the scope changes the minimum role',
      managerS1,
      subject,
      { minRole: 'public', scopeId: S1 },
      allowed,
    ],
    [
      'a global manager moves it to another scope',
      globalManager,
      subject,
      { minRole: 'viewer', scopeId: S2 },
      allowed,
    ],
    [
      'a global manager removes the scope',
      globalManager,
      subject,
      { minRole: 'viewer', scopeId: null },
      allowed,
    ],
    [
      'a scoped manager cannot move it into a scope they do not hold',
      managerS1,
      subject,
      { minRole: 'viewer', scopeId: S2 },
      refused('out_of_scope'),
    ],
    [
      'a scoped manager cannot remove the scope',
      managerS1,
      subject,
      { minRole: 'viewer', scopeId: null },
      refused('out_of_scope'),
    ],
    [
      'a manager of another scope cannot change an image of this one',
      person('ms2', on('manager', S2)),
      subject,
      { minRole: 'public', scopeId: S1 },
      refused('out_of_scope'),
    ],
    [
      'an editor cannot change the visibility',
      editorS1,
      subject,
      { minRole: 'public', scopeId: S1 },
      refused('insufficient_role'),
    ],
    [
      'an editor who uploaded the image cannot change it either',
      editorS1,
      image({ scopeId: S1, createdBy: 'es1' }),
      { minRole: 'public', scopeId: S1 },
      refused('insufficient_role'),
    ],
  ])('%s', (_label, actor, current, next, expected) => {
    expect(canChangeImageVisibility(actor, current, next)).toEqual(expected);
  });
});

describe('uploadableScopes', () => {
  const scopes = [{ id: S1 }, { id: S2 }];

  it('offers every scope and no scope to a global editor', () => {
    expect(uploadableScopes(globalEditor, scopes)).toEqual({ global: true, scopeIds: [S1, S2] });
  });

  it('offers only their own scope, and not "no scope", to a scoped editor', () => {
    expect(uploadableScopes(editorS1, scopes)).toEqual({ global: false, scopeIds: [S1] });
  });

  it('offers nothing to a member or a viewer', () => {
    expect(uploadableScopes(member, scopes)).toEqual({ global: false, scopeIds: [] });
    expect(uploadableScopes(viewer, scopes)).toEqual({ global: false, scopeIds: [] });
  });

  it('agrees with canUploadImage for every choice', () => {
    for (const actor of [admin, globalEditor, editorS1, editorS2, member, viewer]) {
      const offered = uploadableScopes(actor, scopes);
      expect(canUploadImage(actor, null).allowed).toBe(offered.global);
      for (const { id } of scopes) {
        expect(canUploadImage(actor, id).allowed).toBe(offered.scopeIds.includes(id));
      }
    }
  });
});

describe('manageableScopes', () => {
  const scopes = [{ id: S1 }, { id: S2 }];

  it('offers every scope and no scope to a global manager and an admin', () => {
    expect(manageableScopes(globalManager, scopes)).toEqual({ global: true, scopeIds: [S1, S2] });
    expect(manageableScopes(admin, scopes)).toEqual({ global: true, scopeIds: [S1, S2] });
  });

  it('offers only their own scope, and not "no scope", to a scoped manager', () => {
    expect(manageableScopes(managerS1, scopes)).toEqual({ global: false, scopeIds: [S1] });
  });

  it('offers nothing to an editor, a member or a viewer', () => {
    for (const actor of [globalEditor, editorS1, member, viewer]) {
      expect(manageableScopes(actor, scopes)).toEqual({ global: false, scopeIds: [] });
    }
  });

  it('agrees with canChangeImageVisibility for an image that has no scope yet', () => {
    const subject = image({ scopeId: null });
    for (const actor of [admin, globalManager, managerS1, globalEditor, member]) {
      const offered = manageableScopes(actor, scopes);
      for (const { id } of scopes) {
        const decision = canChangeImageVisibility(actor, subject, {
          minRole: 'viewer',
          scopeId: id,
        });
        expect(decision.allowed).toBe(offered.scopeIds.includes(id) && offered.global);
      }
    }
  });
});

describe('filterableRoles', () => {
  it('offers every level up to the highest role of the actor, widest audience first', () => {
    expect(filterableRoles(admin)).toEqual([
      'public',
      'viewer',
      'member',
      'editor',
      'manager',
      'admin',
    ]);
    expect(filterableRoles(editorS1)).toEqual(['public', 'viewer', 'member', 'editor']);
    expect(filterableRoles(managerS1)).toEqual(['public', 'viewer', 'member', 'editor', 'manager']);
  });
});
