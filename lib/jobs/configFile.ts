// Jobs — reads config/jobs.yml on the hub. The only module here that touches
// js-yaml and the filesystem; everything else takes the parsed JobsConfig.
//
// Re-read when the file's mtime changes, so a local edit shows on the next
// request; on Railway the file only changes with a deploy.
import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import { parseJobsConfig } from "./config.ts";
import type { JobsConfig } from "./config.ts";

let cached: { mtimeMs: number; file: string; config: JobsConfig } | null = null;

export function jobsConfigPath(): string {
  return process.env.JOBS_CONFIG_PATH || path.join(process.cwd(), "config", "jobs.yml");
}

export function getJobsConfig(): JobsConfig {
  const file = jobsConfigPath();
  const { mtimeMs } = fs.statSync(file);
  if (cached && cached.file === file && cached.mtimeMs === mtimeMs) return cached.config;
  const config = parseJobsConfig(yaml.load(fs.readFileSync(file, "utf8")));
  cached = { mtimeMs, file, config };
  return config;
}
