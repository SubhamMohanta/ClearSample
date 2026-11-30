import { describe, expect, it } from "vitest";
import { GET as listGenres } from "@/app/api/v1/genres/route";
import {
  DELETE as deleteSample,
  GET as getSample,
  PATCH as patchSample,
} from "@/app/api/v1/samples/[id]/route";
import { GET as listSamples, POST as postSample } from "@/app/api/v1/samples/route";
import { getPrisma } from "@/lib/prisma";
import { loginAs, logout } from "../helpers/auth";
import { useCleanDatabase } from "../helpers/db";
import {
  createAdmin,
  createGenre,
  createProducer,
  createRightsHolder,
  createSample,
  sampleInput,
} from "../helpers/factories";
import { getRequest, idContext, jsonRequest, readBody } from "../helpers/http";

useCleanDatabase();

function list(query = "") {
  return listSamples(getRequest(`/api/v1/samples${query}`), undefined);
}

describe("POST /api/v1/samples", () => {
  it("creates a draft owned by the logged-in rights holder", async () => {
    const genre = await createGenre();
    const rightsHolder = await createRightsHolder();
    loginAs(rightsHolder);

    const response = await postSample(
      jsonRequest("POST", "/api/v1/samples", sampleInput(genre.id)),
      undefined,
    );
    const body = await readBody(response);

    expect(response.status).toBe(201);
    expect(body.data).toMatchObject({ title: "Midnight Rhodes", status: "DRAFT", currency: "INR" });
    expect(body.data.rightsHolder.id).toBe(rightsHolder.profileId);
  });

  it("ignores an owner supplied by the client", async () => {
    const genre = await createGenre();
    const other = await createRightsHolder();
    loginAs(await createRightsHolder());

    const response = await postSample(
      jsonRequest(
        "POST",
        "/api/v1/samples",
        sampleInput(genre.id, { rightsHolderId: other.profileId }),
      ),
      undefined,
    );

    expect(response.status).toBe(400);
    expect(await getPrisma().sample.count()).toBe(0);
  });

  it("does not let an unverified rights holder publish", async () => {
    const genre = await createGenre();
    loginAs(await createRightsHolder({ verificationStatus: "UNVERIFIED" }));

    const response = await postSample(
      jsonRequest("POST", "/api/v1/samples", sampleInput(genre.id, { status: "PUBLISHED" })),
      undefined,
    );

    expect(response.status).toBe(403);
    expect(await getPrisma().sample.count()).toBe(0);
  });

  it("lets a verified rights holder publish", async () => {
    const genre = await createGenre();
    loginAs(await createRightsHolder());

    const response = await postSample(
      jsonRequest("POST", "/api/v1/samples", sampleInput(genre.id, { status: "PUBLISHED" })),
      undefined,
    );

    expect(response.status).toBe(201);
    expect((await readBody(response)).data.status).toBe("PUBLISHED");
  });

  it.each([
    ["a negative price", { priceMinor: -1 }],
    ["a fractional price", { priceMinor: 10.5 }],
    ["an impossible tempo", { bpm: 5000 }],
    ["an unknown genre", { genreId: crypto.randomUUID() }],
    ["a missing title", { title: "" }],
  ])("rejects %s", async (_label, change) => {
    const genre = await createGenre();
    loginAs(await createRightsHolder());

    const response = await postSample(
      jsonRequest("POST", "/api/v1/samples", sampleInput(genre.id, change)),
      undefined,
    );

    expect(response.status).toBe(400);
  });
});

describe("GET /api/v1/samples", () => {
  it("shows only published samples to visitors", async () => {
    const rightsHolder = await createRightsHolder();
    await createSample(rightsHolder.profileId, { title: "Public", status: "PUBLISHED" });
    await createSample(rightsHolder.profileId, { title: "Hidden draft", status: "DRAFT" });
    await createSample(rightsHolder.profileId, { title: "Old", status: "ARCHIVED" });

    const body = await readBody(await list());

    expect(body.data.map((s: { title: string }) => s.title)).toEqual(["Public"]);
    expect(body.meta).toEqual({ page: 1, pageSize: 20, total: 1, totalPages: 1 });
  });

  it("does not let a visitor ask for drafts with ?status=DRAFT", async () => {
    const rightsHolder = await createRightsHolder();
    await createSample(rightsHolder.profileId, { status: "DRAFT" });
    loginAs(await createProducer());

    const body = await readBody(await list("?status=DRAFT"));

    expect(body.data).toEqual([]);
  });

  it("shows the rights holder's verification status and hides the full audio file", async () => {
    const rightsHolder = await createRightsHolder();
    const sample = await createSample(rightsHolder.profileId);
    await getPrisma().sample.update({
      where: { id: sample.id },
      data: { audioFileReference: "samples/secret/original.wav" },
    });

    const text = await (await list()).text();

    expect(JSON.parse(text).data[0].rightsHolder.verificationStatus).toBe("VERIFIED");
    expect(text).not.toContain("original.wav");
  });

  it("lists a rights holder's own samples, in every status, with mine=true", async () => {
    const owner = await createRightsHolder();
    const other = await createRightsHolder();
    await createSample(owner.profileId, { title: "Mine draft", status: "DRAFT" });
    await createSample(owner.profileId, { title: "Mine live", status: "PUBLISHED" });
    await createSample(other.profileId, { title: "Not mine", status: "DRAFT" });
    loginAs(owner);

    const body = await readBody(await list("?mine=true&sort=title"));

    expect(body.data.map((s: { title: string }) => s.title)).toEqual(["Mine draft", "Mine live"]);
  });

  it("refuses mine=true for a producer", async () => {
    loginAs(await createProducer());

    expect((await list("?mine=true")).status).toBe(403);
  });

  it("filters by genre, tempo, key and price", async () => {
    const rightsHolder = await createRightsHolder();
    const house = await createGenre("House");
    const jazz = await createGenre("Jazz");
    await createSample(rightsHolder.profileId, {
      title: "Target",
      genreId: house.id,
      bpm: 124,
      musicalKey: "F minor",
      priceMinor: 30_000,
    });
    await createSample(rightsHolder.profileId, { title: "Wrong genre", genreId: jazz.id, bpm: 124 });
    await createSample(rightsHolder.profileId, { title: "Too fast", genreId: house.id, bpm: 170 });
    await createSample(rightsHolder.profileId, {
      title: "Too expensive",
      genreId: house.id,
      bpm: 124,
      musicalKey: "F minor",
      priceMinor: 900_000,
    });

    const body = await readBody(
      await list("?genre=house&minBpm=120&maxBpm=130&key=f%20minor&maxPrice=50000"),
    );

    expect(body.data.map((s: { title: string }) => s.title)).toEqual(["Target"]);
  });

  it("searches titles without caring about letter case", async () => {
    const rightsHolder = await createRightsHolder();
    await createSample(rightsHolder.profileId, { title: "Dusty Vinyl Break" });
    await createSample(rightsHolder.profileId, { title: "Clean Synth Pad" });

    const body = await readBody(await list("?q=VINYL"));

    expect(body.data.map((s: { title: string }) => s.title)).toEqual(["Dusty Vinyl Break"]);
  });

  it("sorts and paginates", async () => {
    const rightsHolder = await createRightsHolder();
    for (const priceMinor of [300, 100, 200]) {
      await createSample(rightsHolder.profileId, { priceMinor });
    }

    const pageOne = await readBody(await list("?sort=price_asc&pageSize=2&page=1"));
    const pageTwo = await readBody(await list("?sort=price_asc&pageSize=2&page=2"));

    expect(pageOne.data.map((s: { priceMinor: number }) => s.priceMinor)).toEqual([100, 200]);
    expect(pageTwo.data.map((s: { priceMinor: number }) => s.priceMinor)).toEqual([300]);
    expect(pageOne.meta).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
  });

  it.each(["?pageSize=1000", "?page=0", "?sort=random", "?minBpm=200&maxBpm=100"])(
    "rejects the invalid query %s",
    async (query) => {
      expect((await list(query)).status).toBe(400);
    },
  );
});

describe("GET /api/v1/samples/:id", () => {
  it("returns a published sample to anyone", async () => {
    const rightsHolder = await createRightsHolder();
    const sample = await createSample(rightsHolder.profileId);

    const response = await getSample(getRequest("/x"), idContext(sample.id));

    expect(response.status).toBe(200);
    expect((await readBody(response)).data.id).toBe(sample.id);
  });

  it("hides a draft from everyone except its owner and admins", async () => {
    const owner = await createRightsHolder();
    const draft = await createSample(owner.profileId, { status: "DRAFT" });

    logout();
    expect((await getSample(getRequest("/x"), idContext(draft.id))).status).toBe(404);

    loginAs(await createRightsHolder());
    expect((await getSample(getRequest("/x"), idContext(draft.id))).status).toBe(404);

    loginAs(owner);
    expect((await getSample(getRequest("/x"), idContext(draft.id))).status).toBe(200);

    loginAs(await createAdmin());
    expect((await getSample(getRequest("/x"), idContext(draft.id))).status).toBe(200);
  });

  it("answers 404 for an unknown or malformed id", async () => {
    expect((await getSample(getRequest("/x"), idContext(crypto.randomUUID()))).status).toBe(404);
    expect((await getSample(getRequest("/x"), idContext("not-a-uuid"))).status).toBe(404);
  });
});

describe("PATCH and DELETE /api/v1/samples/:id (ownership)", () => {
  it("lets the owner update their sample", async () => {
    const owner = await createRightsHolder();
    const sample = await createSample(owner.profileId);
    loginAs(owner);

    const response = await patchSample(
      jsonRequest("PATCH", "/x", { priceMinor: 99_000, title: "Renamed" }),
      idContext(sample.id),
    );

    expect(response.status).toBe(200);
    expect((await readBody(response)).data).toMatchObject({ priceMinor: 99_000, title: "Renamed" });
  });

  it("stops another rights holder from updating or deleting it", async () => {
    const owner = await createRightsHolder();
    const sample = await createSample(owner.profileId, { title: "Original" });
    loginAs(await createRightsHolder());

    const patchResponse = await patchSample(
      jsonRequest("PATCH", "/x", { title: "Hijacked" }),
      idContext(sample.id),
    );
    const deleteResponse = await deleteSample(jsonRequest("DELETE", "/x"), idContext(sample.id));

    expect(patchResponse.status).toBe(403);
    expect(deleteResponse.status).toBe(403);
    const stored = await getPrisma().sample.findUniqueOrThrow({ where: { id: sample.id } });
    expect(stored.title).toBe("Original");
    expect(stored.deletedAt).toBeNull();
  });

  it("does not reveal another rights holder's draft when they try to edit it", async () => {
    const owner = await createRightsHolder();
    const draft = await createSample(owner.profileId, { status: "DRAFT" });
    loginAs(await createRightsHolder());

    const response = await patchSample(
      jsonRequest("PATCH", "/x", { title: "Hijacked" }),
      idContext(draft.id),
    );

    expect(response.status).toBe(404);
  });

  it("does not let an unverified owner publish through an update", async () => {
    const owner = await createRightsHolder({ verificationStatus: "PENDING" });
    const draft = await createSample(owner.profileId, { status: "DRAFT" });
    loginAs(owner);

    const response = await patchSample(
      jsonRequest("PATCH", "/x", { status: "PUBLISHED" }),
      idContext(draft.id),
    );

    expect(response.status).toBe(403);
  });

  it("soft-deletes: the sample disappears from the API but the row remains", async () => {
    const owner = await createRightsHolder();
    const sample = await createSample(owner.profileId);
    loginAs(owner);

    const response = await deleteSample(jsonRequest("DELETE", "/x"), idContext(sample.id));

    expect(response.status).toBe(200);
    expect((await getSample(getRequest("/x"), idContext(sample.id))).status).toBe(404);
    expect((await readBody(await list())).data).toEqual([]);
    const stored = await getPrisma().sample.findUniqueOrThrow({ where: { id: sample.id } });
    expect(stored.deletedAt).not.toBeNull();
  });

  it("rejects an empty update", async () => {
    const owner = await createRightsHolder();
    const sample = await createSample(owner.profileId);
    loginAs(owner);

    const response = await patchSample(jsonRequest("PATCH", "/x", {}), idContext(sample.id));

    expect(response.status).toBe(400);
  });
});

describe("GET /api/v1/genres", () => {
  it("lists genres alphabetically", async () => {
    await createGenre("Techno");
    await createGenre("Ambient");

    const body = await readBody(await listGenres(getRequest("/api/v1/genres"), undefined));

    expect(body.data.map((g: { name: string }) => g.name)).toEqual(["Ambient", "Techno"]);
  });
});
