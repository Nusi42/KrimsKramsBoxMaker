// What the tools have to know about the repository they lie in, from the file
// kit.config.json in its root:
//
//   name     as people write it, in plain letters, "KrimsKramsBoxMaker"
//   id       small letters and digits: the name of its settings and of its
//            folder of private patterns, ~/.config/<id>/
//   website  its public address, if it has one
//
// and for a release, where they differ from the usual:
//
//   site     the folder the build makes for the website, "dist"
//   before   scripts of package.json to run before the build, []
//   pinned   a JSON file of public files ({ name: { sha256 } }) that the scan of
//            what ships passes unread
//   notes    { reader, words }: who the release notes are for, and the program's
//            own names they use
//
// Without a valid file every tool fails. One that went on without it would
// take the master for a plain clone, where less is checked.
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The root of the repository: the tools lie in kit/tools/lib, in the kit itself in src/tools/lib. */
export const ROOT = join(import.meta.dirname, "..", "..", "..");
export const CONFIG_FILE = "kit.config.json";

/**
 * @param {string} text
 * @typedef {{ name: string, id: string, website?: string, site: string, before: string[],
 *   pinned?: string, notes?: { reader: string, words: string } }} Config
 * @returns {Config}
 */
export function parseConfig(text) {
  const { name, id, website, site = "dist", before = [], pinned, notes } = JSON.parse(text);
  const bad = (what) => new Error(`${CONFIG_FILE}: ${what}`);
  // It is a part of file names and web addresses.
  if (typeof name !== "string" || !/^[A-Za-z][A-Za-z0-9-]*$/.test(name))
    throw bad('"name" has to be plain letters, digits and dashes');
  if (typeof id !== "string" || !/^[a-z][a-z0-9]*$/.test(id))
    throw bad('"id" has to be small letters and digits');
  // It is let through by the private-data guard, so it must be no more than an address.
  if (website !== undefined && !/^https:\/\/[\w.-]+\/[\w./-]*$/.test(website))
    throw bad('"website" is not an https address with a path');
  if (typeof site !== "string" || !/^dist(\/[\w-]+)*$/.test(site))
    throw bad('"site" is not a folder in dist');
  if (!Array.isArray(before) || !before.every((s) => /^[\w:-]+$/.test(s)))
    throw bad('"before" is not a list of scripts');
  if (pinned !== undefined && typeof pinned !== "string") throw bad('"pinned" is not a file');
  if (notes !== undefined && !(notes.reader && notes.words))
    throw bad('"notes" needs "reader" and "words"');
  return {
    name,
    id,
    site,
    before,
    ...(website !== undefined && { website }),
    ...(pinned !== undefined && { pinned }),
    ...(notes !== undefined && { notes }),
  };
}

export const CONFIG = Object.freeze(parseConfig(readFileSync(join(ROOT, CONFIG_FILE), "utf8")));

/** The name of a setting of this repository in the environment: `<ID>_<NAME>`. */
export const setting = (name) => `${CONFIG.id.toUpperCase()}_${name}`;
