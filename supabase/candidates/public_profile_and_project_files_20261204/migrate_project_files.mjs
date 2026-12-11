import { createClient } from "@supabase/supabase-js";

const PROJECT_REF = "dgbubqnzzttdkmlnifsa";
const SOURCE_BUCKET = "project_files";
const PUBLIC_BUCKET = "susanoo_public_assets";
const PRIVATE_BUCKET = "project_files_private";
const PUBLIC_PREFIX = "legacy_migrated/";
const PAGE_SIZE = 100;
const IMAGE_LIMIT = 10 * 1024 * 1024;
const PRIVATE_LIMIT = 100 * 1024 * 1024;
const IMAGE_ROOTS = new Set(["avatars", "banners", "profiles", "projects"]);

function modeFromArgs() {
  const args = process.argv.slice(2);
  if (args.length === 0 || (args.length === 1 && args[0] === "--dry-run")) return "dry-run";
  if (args.length === 1 && args[0] === "--apply") return "apply";
  if (args.length === 1 && args[0] === "--resume") return "resume";
  throw new Error("Use --dry-run, --apply, or --resume.");
}

function getSupabaseClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const rawKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const key = rawKey.trim();
  if (!url || !key) {
    throw new Error("Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SECRET_KEY in this terminal.");
  }

  if (
    !/^[\x21-\x7E]+$/.test(key) ||
    (!key.startsWith("sb_secret_") && !key.startsWith("eyJ"))
  ) {
    throw new Error("The key value is malformed. Copy the full sb_secret_... value from Secret keys; do not use its dashboard label.");
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("SUPABASE_URL is not a valid URL.");
  }

  if (parsed.hostname !== PROJECT_REF + ".supabase.co") {
    throw new Error("SUPABASE_URL does not match the SUSANOO project ref.");
  }

  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function safeSize(file) {
  const size = Number(file?.metadata?.size);
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new Error("An object has missing or invalid size metadata.");
  }
  return size;
}

async function listAllObjects(client, bucket) {
  const output = [];
  const visitedFolders = new Set();

  async function walk(folder) {
    if (visitedFolders.has(folder)) return;
    visitedFolders.add(folder);

    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await client.storage.from(bucket).list(folder, {
        limit: PAGE_SIZE,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) {
        const status = String(error.statusCode || error.status || "unknown")
          .replace(/[^0-9A-Za-z_-]/g, "")
          .slice(0, 24);
        const code = String(error.error || error.code || error.name || "unknown")
          .replace(/[^0-9A-Za-z_. -]/g, "")
          .slice(0, 60);
        const message = String(error.message || "")
          .replace(/https?:\/\/[^\s"'<>]+/gi, "[url]")
          .replace(/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+\b/g, "[api-key]")
          .replace(/\beyJ[A-Za-z0-9._-]+\b/g, "[legacy-token]")
          .replace(/[\r\n\t]/g, " ")
          .slice(0, 120);
        const original = error.originalError && typeof error.originalError === "object"
          ? error.originalError
          : null;
        const cause = original?.cause && typeof original.cause === "object"
          ? original.cause
          : original;
        const transportCode = String(cause?.code || cause?.errno || "unknown")
          .replace(/[^0-9A-Za-z_.-]/g, "")
          .slice(0, 40);
        const transportName = String(cause?.name || "Error")
          .replace(/[^0-9A-Za-z_.-]/g, "")
          .slice(0, 40);
        const transportMessage = String(cause?.message || "")
          .replace(/https?:\/\/[^\s"'<>]+/gi, "[url]")
          .replace(/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+\b/g, "[api-key]")
          .replace(/\beyJ[A-Za-z0-9._-]+\b/g, "[legacy-token]")
          .replace(/[\r\n\t]/g, " ")
          .slice(0, 120);
        throw new Error(
          "Storage listing failed for " + bucket + " (status " + status +
          ", code " + code + (message ? ", message " + message : "") +
          "; transport " + transportName + "/" + transportCode +
          (transportMessage ? ": " + transportMessage : "") + ")."
        );
      }

      const entries = data || [];
      for (const entry of entries) {
        const path = folder ? folder + "/" + entry.name : entry.name;
        if (!entry.id && !entry.metadata) {
          await walk(path);
          continue;
        }
        if (path.split("/").some((part) => part === "" || part === "." || part === "..")) {
          throw new Error("Storage returned an unsafe object path.");
        }
        output.push({
          path,
          size: safeSize(entry),
          mime: String(entry.metadata?.mimetype || entry.metadata?.contentType || "").toLowerCase(),
        });
      }

      if (entries.length < PAGE_SIZE) break;
    }
  }

  await walk("");
  return output;
}

function destinationFor(source) {
  const root = source.path.split("/")[0];
  if (IMAGE_ROOTS.has(root)) {
    return {
      bucket: PUBLIC_BUCKET,
      path: PUBLIC_PREFIX + source.path,
      kind: "public-image",
    };
  }
  return {
    bucket: PRIVATE_BUCKET,
    path: source.path,
    kind: "private-source",
  };
}

function validateInventory(objects) {
  const media = objects.filter((item) => IMAGE_ROOTS.has(item.path.split("/")[0]));
  const privateObjects = objects.filter((item) => !IMAGE_ROOTS.has(item.path.split("/")[0]));
  const html = privateObjects.filter((item) => item.path.toLowerCase().endsWith(".html"));
  const text = privateObjects.filter((item) => item.path.toLowerCase().endsWith(".txt"));
  const unsupported = privateObjects.filter((item) =>
    !item.path.toLowerCase().endsWith(".html") && !item.path.toLowerCase().endsWith(".txt")
  );

  if (objects.length !== 58 || media.length !== 37 || privateObjects.length !== 21 ||
      html.length !== 20 || text.length !== 1 || unsupported.length !== 0) {
    throw new Error("The legacy inventory no longer matches the reviewed 58-object classification.");
  }

  for (const image of media) {
    if (image.size > IMAGE_LIMIT) {
      throw new Error("An image exceeds the 10 MiB public asset bucket limit.");
    }
    if (image.mime && image.mime !== "image/jpeg" && image.mime !== "image/png" && image.mime !== "image/webp") {
      throw new Error("A legacy media object has an unsupported image MIME type.");
    }
  }

  for (const source of privateObjects) {
    if (source.size > PRIVATE_LIMIT) {
      throw new Error("A private source file exceeds the 100 MiB project bucket limit.");
    }
  }

  return { media, privateObjects, html, text };
}

async function countLegacyPublicUrls(client, files) {
  const candidates = files.filter((item) => {
    const lower = item.path.toLowerCase();
    return item.mime.startsWith("text/") ||
      [".html", ".htm", ".css", ".js", ".json", ".txt", ".xml", ".svg"].some((ext) => lower.endsWith(ext));
  });

  let occurrences = 0;
  for (const file of candidates) {
    const { data, error } = await client.storage.from(SOURCE_BUCKET).download(file.path);
    if (error || !data) throw new Error("Could not inspect a text object before migration.");
    const body = await data.text();
    const matches = body.match(/\/(?:storage\/v1)?\/?object\/public\/project_files\//gi);
    if (matches) occurrences += matches.length;
  }
  return { candidates: candidates.length, occurrences };
}

async function copyObjects(client, sources, targetSets) {
  const plan = sources.map((source) => ({ source, target: destinationFor(source) }));

  for (const item of plan) {
    const targetMap = targetSets.get(item.target.bucket);
    const existing = targetMap.get(item.target.path);
    if (existing && existing.size !== item.source.size) {
      throw new Error("A target path exists with a different size; no further copies were attempted.");
    }
  }

  let copied = 0;
  let alreadyPresent = 0;
  for (const item of plan) {
    const targetMap = targetSets.get(item.target.bucket);
    const existing = targetMap.get(item.target.path);
    if (existing) {
      alreadyPresent += 1;
      continue;
    }

    const { error } = await client.storage.from(SOURCE_BUCKET).copy(
      item.source.path,
      item.target.path,
      { destinationBucket: item.target.bucket }
    );
    if (error) throw new Error("Storage copy stopped; completed copies remain and can be checked with --resume.");
    copied += 1;
  }

  const [publicAfter, privateAfter] = await Promise.all([
    listAllObjects(client, PUBLIC_BUCKET),
    listAllObjects(client, PRIVATE_BUCKET),
  ]);
  const publicMap = new Map(publicAfter.map((file) => [file.path, file]));
  const privateMap = new Map(privateAfter.map((file) => [file.path, file]));

  for (const item of plan) {
    const targetMap = item.target.bucket === PUBLIC_BUCKET ? publicMap : privateMap;
    const actual = targetMap.get(item.target.path);
    if (!actual || actual.size !== item.source.size) {
      throw new Error("Post-copy verification failed; keep the legacy bucket unchanged and inspect the copy.");
    }
  }

  return { copied, alreadyPresent, verified: plan.length };
}

async function main() {
  const mode = modeFromArgs();
  const client = getSupabaseClient();

  const [source, publicTargets, privateTargets] = await Promise.all([
    listAllObjects(client, SOURCE_BUCKET),
    listAllObjects(client, PUBLIC_BUCKET),
    listAllObjects(client, PRIVATE_BUCKET),
  ]);
  const groups = validateInventory(source);
  const textScan = await countLegacyPublicUrls(client, source);
  const targetSets = new Map([
    [PUBLIC_BUCKET, new Map(publicTargets.map((file) => [file.path, file]))],
    [PRIVATE_BUCKET, new Map(privateTargets.map((file) => [file.path, file]))],
  ]);
  const plan = source.map((item) => ({ source: item, target: destinationFor(item) }));
  const collisions = plan.filter((item) =>
    targetSets.get(item.target.bucket).has(item.target.path)
  );
  const mismatchedCollisions = collisions.filter((item) =>
    targetSets.get(item.target.bucket).get(item.target.path).size !== item.source.size
  );

  const bytes = source.reduce((total, item) => total + item.size, 0);
  console.log("Projeto confirmado: " + PROJECT_REF);
  console.log("Modo: " + mode);
  console.log("Origem: " + source.length + " objetos; " + bytes + " bytes");
  console.log("Plano: " + groups.media.length + " imagens públicas; " + groups.privateObjects.length + " arquivos privados");
  console.log("HTML/texto inspecionado: " + textScan.candidates + " objetos; referências antigas encontradas: " + textScan.occurrences);
  console.log("Alvos já existentes: " + collisions.length + "; tamanhos divergentes: " + mismatchedCollisions.length);

  if (mismatchedCollisions.length > 0) {
    throw new Error("A target path exists with a different size; resolve the collision before copying.");
  }
  if (textScan.occurrences > 0) {
    throw new Error("Text objects still reference public project_files URLs; stop and review before applying.");
  }

  if (mode === "dry-run") {
    console.log("Dry-run concluído. Nenhum objeto foi copiado ou removido.");
    return;
  }

  if (mode === "apply" && collisions.length > 0) {
    throw new Error("Use --resume only after confirming these are copies from an interrupted migration.");
  }

  const result = await copyObjects(client, source, targetSets);
  console.log("Cópias novas: " + result.copied);
  console.log("Cópias existentes verificadas: " + result.alreadyPresent);
  console.log("Objetos verificados por tamanho: " + result.verified);
  console.log("Nenhum objeto de origem foi removido; agora execute 04_storage_finalize.sql.");
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : "unknown_error";
  console.error("Migração interrompida: " + message);
  console.error("Não altere a visibilidade de project_files até que os pós-checks passem.");
  process.exitCode = 1;
});
