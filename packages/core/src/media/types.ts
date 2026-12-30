// Domain types of the media module.
import type { Role } from '../access/types';
import type { AllowedType } from './constants';

/** An image of the library. The files are in object storage, under keys derived from `id`. */
export type Image = {
  id: string;
  /** The name of the uploaded file, for display only. */
  filename: string;
  altText: string;
  mimeType: AllowedType;
  /** Of the stored original. */
  sizeBytes: number;
  width: number;
  height: number;
  /** Public means the files are in the public bucket. */
  minRole: Role;
  /** The scopes of the image, none when it has no scope. */
  scopeIds: string[];
  /** The uploader, or null once their account was deleted. */
  createdBy: string | null;
  createdAt: Date;
};

export type ImagesPage = {
  images: Image[];
  total: number;
  page: number;
  pageSize: number;
};

/** What an editor gives to upload an image. */
export type UploadInput = {
  file: { name: string; bytes: Buffer };
  altText: string;
  minRole: Role;
  scopeIds: string[];
};

/** What can be changed on an image. A field that is left out stays as it is. */
export type ImagePatch = {
  altText?: string;
  minRole?: Role;
  scopeIds?: string[];
};
