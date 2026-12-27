#!/usr/bin/env node
/**
 * Copy the pipeline's last step to where it is published: the days, which are
 * the same in every language, into this package's `assets/mass-propers/`; and
 * each language's stores, and its Martyrology where it has one, into its
 * package's `assets/mass-propers/<code>/` and `assets/martyrologium/<code>/`.
 *
 * The pipeline writes to `.divinum-officium/`, which is not committed, and the
 * propers run to megabytes per language, so they are not committed either. This
 * is the one place the two meet, and it is run by hand rather than at build
 * time, so nothing is ever built from a folder no one can see.
 *
 * The days hold keys and a language's stores say what the keys mean, so the
 * two are right for each other only when they come from one run of the
 * pipeline. As they are copied, the version of the days is written beside the
 * days and beside every language's stores (`data-version`): the builds carry
 * it into the packages, and the calendar refuses stores keyed to other days.
 *
 * The Ordo Missae is read from the sources beside the days, into
 * `.divinum-officium/ordo/`: its structure, the same in every language, goes
 * with the days (`assets/mass-propers/Ordo/`) and is part of their version;
 * each language's words for it go with its stores, as `ordo.yml`.
 *
 * A language the pipeline produces but that has no package is reported rather
 * than dropped: it needs a `languages/<code>/package.json` before it can ship.
 */
import { cp, rm, readdir, stat, mkdir, writeFile } from "fs/promises";
import { join, resolve } from "path";
import { consola } from "consola";
import { DATA_VERSION_FILE, daysVersion } from "./assets.mjs";

const SOURCE = ".divinum-officium/step12";
/** Where the pipeline writes the Ordo Missae, read from the sources apart from the days. */
const ORDO_SOURCE = ".divinum-officium/ordo";
/** The tree of the Ordo's structure, filed with the days. */
const ORDO_TREE = "Ordo";
const PACKAGES = "languages";

/** The trees of days, and of the commons' Masses, the pipeline writes once, beside the languages. */
const DAY_TREES = ["Sancti", "Tempora", "Commune"];

/** Where this package bundles the days from. */
const DAYS = join("assets", "mass-propers");

async function directorySize(dir) {
  let bytes = 0;
  let files = 0;
  for (const entry of await readdir(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    bytes += (await stat(join(entry.parentPath, entry.name))).size;
    files++;
  }
  return { bytes, files };
}

async function exists(path) {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** The tree the pipeline writes the Martyrology to, under each language. */
const MARTYROLOGY = "Martyrologium";

function isMartyrology(path, code) {
  return resolve(path).startsWith(resolve(join(SOURCE, code, MARTYROLOGY)));
}

async function report(code, target) {
  const { bytes, files } = await directorySize(target);
  consola.success(
    `${code}: ${files} files (${(bytes / 1048576).toFixed(1)} MB) → ${target}`
  );
}

async function main() {
  if (!(await exists(SOURCE))) {
    consola.error(
      `${SOURCE} does not exist. Run the pipeline first: pnpm pipeline`
    );
    process.exit(1);
  }

  if (!(await exists(join(ORDO_SOURCE, ORDO_TREE)))) {
    consola.error(
      `${ORDO_SOURCE} does not exist. The Ordo is read from the sources: run the whole pipeline, pnpm pipeline`
    );
    process.exit(1);
  }

  // The days, keys only, bundled with the calendar for every language, and the
  // structure of the Ordo beside them.
  await rm(DAYS, { recursive: true, force: true });
  for (const tree of DAY_TREES) {
    await cp(join(SOURCE, tree), join(DAYS, tree), { recursive: true });
  }
  await cp(join(ORDO_SOURCE, ORDO_TREE), join(DAYS, ORDO_TREE), { recursive: true });
  await report("days", DAYS);

  // What the days are, for the stores copied below to be held to.
  const dataVersion = daysVersion([...DAY_TREES, ORDO_TREE].map((tree) => join(DAYS, tree)));
  await writeFile(join(DAYS, DATA_VERSION_FILE), `${dataVersion}\n`, "utf-8");
  consola.info(`days of version ${dataVersion}`);

  const unpackaged = [];
  for (const entry of await readdir(SOURCE, { withFileTypes: true })) {
    if (!entry.isDirectory() || DAY_TREES.includes(entry.name)) continue;
    const code = entry.name;
    const pkg = join(PACKAGES, code);
    if (!(await exists(join(pkg, "package.json")))) {
      unpackaged.push(code);
      continue;
    }

    // Replace the generated stores and Martyrology only. Anything else in the
    // package's assets — the translations — is hand-maintained and left alone.
    const target = join(pkg, "assets", "mass-propers", code);
    await rm(target, { recursive: true, force: true });
    await mkdir(join(pkg, "assets", "mass-propers"), { recursive: true });
    await cp(join(SOURCE, code), target, {
      recursive: true,
      filter: (src) => !isMartyrology(src, code),
    });
    // The language's words for the Ordo, keyed to its structure.
    if (await exists(join(ORDO_SOURCE, code, "ordo.yml"))) {
      await cp(join(ORDO_SOURCE, code, "ordo.yml"), join(target, "ordo.yml"));
    }
    await writeFile(join(pkg, "assets", "mass-propers", DATA_VERSION_FILE), `${dataVersion}\n`, "utf-8");
    await report(code, target);

    // The Martyrology is not a Mass proper, and is filed under its own name.
    const martyrology = join(pkg, "assets", "martyrologium", code);
    await rm(martyrology, { recursive: true, force: true });
    if (await exists(join(SOURCE, code, MARTYROLOGY))) {
      await mkdir(join(pkg, "assets", "martyrologium"), { recursive: true });
      await cp(join(SOURCE, code, MARTYROLOGY), martyrology, { recursive: true });
      await report(code, martyrology);
    }
  }

  if (unpackaged.length > 0) {
    consola.warn(
      `No package for ${unpackaged.join(", ")}. ` +
        `Add languages/<code>/package.json to publish ${
          unpackaged.length === 1 ? "it" : "them"
        }.`
    );
  }
}

main();
