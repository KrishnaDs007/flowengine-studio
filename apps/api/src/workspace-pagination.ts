import { BadRequestException } from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';

export type WorkspaceCursor = { createdAt: string; id: string };

export function readWorkspacePage(limit: number, cursor?: string) {
  if (limit < 1 || limit > 100) {
    throw new BadRequestException();
  }
  return { cursor: decodeCursor(cursor), fetchLimit: limit + 1 };
}

function decodeCursor(cursor: string | undefined): WorkspaceCursor | null {
  if (cursor === undefined) {
    return null;
  }
  if (
    typeof cursor !== 'string' ||
    !/^(?:[A-Za-z0-9_-]{82}|[A-Za-z0-9_-]{86})$/.test(cursor)
  ) {
    throw new BadRequestException();
  }

  const [createdAt, id] = Buffer.from(cursor, 'base64url')
    .toString('utf8')
    .split('|');
  if (
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{3}(?:\d{3})?Z$/.test(
      createdAt,
    ) ||
    !isISO8601(createdAt, { strict: true, strictSeparator: true }) ||
    !id ||
    !isUUID(id)
  ) {
    throw new BadRequestException();
  }
  return { createdAt, id };
}

export function makeWorkspacePage<T extends { createdAt: string }>(
  rows: T[],
  limit: number,
  getId: (row: T) => string,
) {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor:
      last && rows.length > limit
        ? Buffer.from(`${last.createdAt}|${getId(last)}`).toString('base64url')
        : null,
  };
}
