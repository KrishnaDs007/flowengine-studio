import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';

export type WorkspaceCursor = { createdAt: Date; id: string };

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
  if (typeof cursor !== 'string' || !/^[A-Za-z0-9_-]{82}$/.test(cursor)) {
    throw new BadRequestException();
  }

  const [timestamp, id] = Buffer.from(cursor, 'base64url')
    .toString('utf8')
    .split('|');
  const createdAt = new Date(timestamp);
  if (
    !Number.isFinite(createdAt.getTime()) ||
    createdAt.toISOString() !== timestamp ||
    !id ||
    !isUUID(id)
  ) {
    throw new BadRequestException();
  }
  return { createdAt, id };
}

export function makeWorkspacePage<T extends { createdAt: Date }>(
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
        ? Buffer.from(
            `${last.createdAt.toISOString()}|${getId(last)}`,
          ).toString('base64url')
        : null,
  };
}
