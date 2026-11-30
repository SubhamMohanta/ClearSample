import type { DbClient } from "@/lib/prisma";

export function findAllGenres(db: DbClient) {
  return db.genre.findMany({
    select: { id: true, name: true, slug: true },
    orderBy: { name: "asc" },
  });
}

export function findGenreById(db: DbClient, id: string) {
  return db.genre.findUnique({ where: { id }, select: { id: true } });
}

export function countGenresByIds(db: DbClient, ids: string[]): Promise<number> {
  return db.genre.count({ where: { id: { in: ids } } });
}
