import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getCompoundAnnotation,
  getCompoundProperties,
  getDrugPharmacology,
  InputError,
  REPO,
  searchDrugsAndCompounds,
  searchDrugsByIndication,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.1';

export const META = {
  alias: 'mychem-drug-compounds',
  metaDescription:
    'Zero-key MyChem.info v1 MCP server for chemical and drug identifiers, InChIKey, DrugBank, ChEMBL, DrugCentral indications, pharmacology, and PubChem properties.',
  intro:
    'Live MyChem.info v1 API queries for drug and chemical identifiers, InChIKey resolution, DrugBank/ChEMBL/PubChem cross-references, pharmacology, and therapeutic indications.',
};

export const TOOL_INFO = [
  {
    name: 'search_drugs_and_compounds',
    blurb: 'Search MyChem.info by drug name, brand name, CAS number, ChEMBL ID, or DrugBank ID.',
  },
  {
    name: 'get_compound_annotation',
    blurb: 'Fetch full chemical and drug cross-references by InChIKey, DrugBank ID, or ChEMBL ID.',
  },
  {
    name: 'get_drug_pharmacology',
    blurb: 'Retrieve FDA pharmacology classes, DrugCentral/ChEMBL indications, approvals, and black box status.',
  },
  {
    name: 'get_compound_properties',
    blurb: 'Retrieve molecular formula, MW, XLogP, TPSA, HBD/HBA, Lipinski RO5 violations, and SMILES.',
  },
  {
    name: 'search_drugs_by_indication',
    blurb: 'Search ChEMBL and DrugCentral annotated drugs and clinical candidates by therapeutic indication.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream MyChem.info error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'search_drugs_and_compounds',
    {
      title: 'Search drugs and chemical compounds on MyChem.info',
      description:
        'Search MyChem.info v1 by drug name (e.g. "imatinib", "aspirin"), DrugBank ID, ChEMBL ID, or CAS number to get cross-database identifiers and clinical phase.',
      inputSchema: {
        query: z.string().min(2).describe('Drug or compound query (e.g. "imatinib", "metformin").'),
        limit: z.number().int().min(1).max(30).optional().describe('Maximum compounds to return (default 10, max 30).'),
      },
      annotations: { title: 'Search drugs and chemical compounds on MyChem.info', ...RO },
    },
    wrap((a: any) => searchDrugsAndCompounds(fetchText, a))
  );

  server.registerTool(
    'get_compound_annotation',
    {
      title: 'Get full compound annotation by InChIKey or ID',
      description:
        'Fetch chemical identifiers, DrugBank, ChEMBL, PubChem CID, UNII, RxCUI, ATC codes, formula, molecular weight, and SMILES by InChIKey, DrugBank ID, or ChEMBL ID.',
      inputSchema: {
        compound_id: z.string().min(5).describe('InChIKey (e.g. "KTUFNOKKBVMGRW-UHFFFAOYSA-N"), DrugBank ID ("DB00619"), or ChEMBL ID ("CHEMBL941").'),
      },
      annotations: { title: 'Get full compound annotation by InChIKey or ID', ...RO },
    },
    wrap((a: any) => getCompoundAnnotation(fetchText, a))
  );

  server.registerTool(
    'get_drug_pharmacology',
    {
      title: 'Get drug pharmacology and therapeutic indications',
      description:
        'Retrieve FDA Established Pharmacologic Classes, DrugCentral and ChEMBL MeSH therapeutic indications, clinical phase, approvals, and black box warning status.',
      inputSchema: {
        query: z.string().min(2).describe('Drug name (e.g. "imatinib"), InChIKey, DrugBank ID, or ChEMBL ID.'),
      },
      annotations: { title: 'Get drug pharmacology and therapeutic indications', ...RO },
    },
    wrap((a: any) => getDrugPharmacology(fetchText, a))
  );

  server.registerTool(
    'get_compound_properties',
    {
      title: 'Get physicochemical and drug-likeness properties',
      description:
        'Retrieve PubChem and ChEMBL physicochemical properties including formula, molecular weight, XLogP, TPSA, H-bond donors/acceptors, Lipinski RO5 violations, QED, and SMILES.',
      inputSchema: {
        query: z.string().min(2).describe('Compound name (e.g. "imatinib"), InChIKey, or ChEMBL ID.'),
      },
      annotations: { title: 'Get physicochemical and drug-likeness properties', ...RO },
    },
    wrap((a: any) => getCompoundProperties(fetchText, a))
  );

  server.registerTool(
    'search_drugs_by_indication',
    {
      title: 'Search drugs and clinical candidates by indication',
      description:
        'Search ChEMBL and DrugCentral annotated drugs and clinical candidates by therapeutic indication or disease keyword (e.g. "leukemia", "hypertension", "melanoma").',
      inputSchema: {
        indication: z.string().min(2).describe('Disease or therapeutic indication keyword (e.g. "leukemia", "diabetes").'),
        limit: z.number().int().min(1).max(30).optional().describe('Maximum drugs to return (default 10, max 30).'),
      },
      annotations: { title: 'Search drugs and clinical candidates by indication', ...RO },
    },
    wrap((a: any) => searchDrugsByIndication(fetchText, a))
  );

  return server;
}
