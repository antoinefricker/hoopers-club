// Domain types of the plays module.
import type { Role } from '../access/types';
import type { PublicationStatus } from '../pages/types';
import type { Issue, Play } from './engine';

/** What decides who may view a play. */
export type PlayAudience = { scopeIds: string[]; minRole: Role };

/** The scopes a rule is about: the play's own, or none. */
export type PlaySubject = { scopeIds: string[] };

/** What the rules need to know about a play, as stored. */
export type PlayNode = PlayAudience & {
  id: string;
  publicationStatus: PublicationStatus;
  createdBy: string | null;
};

/** A play as stored, with its document. */
export type PlayRecord = PlayNode & {
  title: string;
  court: Play['court'];
  extent: 'full' | 'half';
  schemaVersion: number;
  data: Play;
  version: number;
  createdAt: Date;
  updatedAt: Date;
};

/** One row of the library. The document is not loaded: lists only need the columns. */
export type PlayListItem = {
  id: string;
  title: string;
  court: Play['court'];
  extent: 'full' | 'half';
  publicationStatus: PublicationStatus;
  /** The scopes of the play, by label; none when the play has no scope. */
  scopes: ScopeOption[];
  minRole: Role;
  updatedAt: Date;
  canPublish: boolean;
  canDelete: boolean;
};

export type PlaysPage = { plays: PlayListItem[]; total: number; page: number; pageSize: number };

export type ScopeOption = { id: string; label: string };

/** The choices of the play form. */
export type PlayChoices = {
  scopeOptions: ScopeOption[];
  canBeUnscoped: boolean;
  canPublish: boolean;
};

/** A play for the editor: the record, what the actor may choose and do, and the issues found. */
export type EditablePlay = PlayRecord &
  PlayChoices & {
    canDelete: boolean;
    /** Whether the actor may change the scope of the play (a manager). */
    canChangeScope: boolean;
    issues: Issue[];
  };

/** A play as a reader gets it: the document and what is needed to show it. */
export type ViewPlay = { id: string; title: string; play: Play };
