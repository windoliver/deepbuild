import { readFileSync } from 'node:fs';

const PE_SIGNATURE = 0x4550;
const PE32_PLUS = 0x20b;
const SECTION_ROW = 40;
const IMPORT_ROW = 20;

export function importsOf(file) {
  const pe = readFileSync(file);
  if (pe.length < 0x40) return [];
  const header = pe.readUInt32LE(0x3c);
  if (header + 24 > pe.length || pe.readUInt32LE(header) !== PE_SIGNATURE) return [];
  const optional = header + 24;
  const directories = optional + (pe.readUInt16LE(optional) === PE32_PLUS ? 112 : 96);
  const firstSection = optional + pe.readUInt16LE(header + 20);
  const sections = Array.from({ length: pe.readUInt16LE(header + 6) }, (_, at) => firstSection + SECTION_ROW * at)
    .map((row) => ({ start: pe.readUInt32LE(row + 12), size: Math.max(pe.readUInt32LE(row + 8), pe.readUInt32LE(row + 16)), inFile: pe.readUInt32LE(row + 20) }));
  const inFile = (address) => {
    const section = sections.find((s) => address >= s.start && address < s.start + s.size);
    return section ? address - section.start + section.inFile : -1;
  };
  const table = pe.readUInt32LE(directories + 8);
  const names = [];
  for (let row = table ? inFile(table) : -1; row >= 0 && pe.readUInt32LE(row + 12); row += IMPORT_ROW) {
    const name = inFile(pe.readUInt32LE(row + 12));
    if (name < 0) break;
    names.push(pe.toString('latin1', name, pe.indexOf(0, name)));
  }
  return names;
}

export const VISUAL_CPP_RUNTIME = /^(vcruntime|msvcp|concrt|vcomp)\d+.*\.dll$/i;
