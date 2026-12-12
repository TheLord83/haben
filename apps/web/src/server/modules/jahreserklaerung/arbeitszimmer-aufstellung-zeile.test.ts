import type postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { leeren, setupTestDb, testDatabaseUrl } from "../../test-db.ts";

/*
 * Netto, Steuer und Privatanteil hängen an der Journalzeile — an Konto, Steuerschlüssel und Kostenstelle —, nicht am
 * Steuersatz und nicht am ganzen Beleg (#3000, Nachprüfung): Zwei Positionen desselben Satzes in zwei Kostenstellen sind
 * zwei Journalzeilen (belegbuchung.ts, document-split.ts), und ohne Vorsteuerabzug bucht das Journal je Satz Netto und
 * Steuer in einem Betrag unter `keineVSt`. In beiden Fällen trägt jede Zeile ihre eigene Position.
 */

describe.skipIf(!testDatabaseUrl)("Jahresaufstellung Arbeitszimmer je Journalzeile (Postgres)", () => {
  let documents: typeof import("../belege/documents.ts");
  let kostenstellen: typeof import("../kostenstellen/index.ts");
  let aufstellung: typeof import("./arbeitszimmer-aufstellung.ts");
  let sql: postgres.Sql;
  const actor = "test-user";
  let fileSeq = 0;

  beforeAll(async () => {
    sql = await setupTestDb();
    documents = await import("../belege/documents.ts");
    kostenstellen = await import("../kostenstellen/index.ts");
    aufstellung = await import("./arbeitszimmer-aufstellung.ts");
  }, 30_000);

  afterAll(async () => {
    await sql?.end();
  });

  beforeEach(async () => {
    fileSeq = 0;
    await leeren(sql)`truncate document_cancellations, vat_returns, allocations, bank_transactions, bank_imports, bank_accounts, cash_entries,
      journal_lines, journal_entries, document_splits, document_amounts, documents, pauschalen, year_closings, company cascade`;
    await sql`insert into company (id, name, strasse, plz, ort, email, steuernummer, bundesland, versteuerung, kontenrahmen, kleinunternehmer, rechtsform)
      values (1, 'Testfirma', 'Musterstraße 1', '93047', 'Regensburg', 'rechnung@example.com', '198/113/10010', 'BY', 'ist', 'SKR03', false, 'einzelunternehmen')`;
  });

  /** 24 von 48 qm: die Hälfte betrieblich, die Hälfte privat */
  const flaeche = { kind: "area", business: 24_000, total: 48_000 } as const;

  /** Eine Position, wie das Formular sie schickt: die Steuer der Entnahme rechnet der Server nach */
  interface Position {
    category: "arbeitszimmer" | "privatentnahme";
    ownAccountId: null;
    kost1Id?: string | null;
    taxRate: number;
    net: number;
    tax?: number | null;
    description: string;
    parentId: number | null;
    allocation?: { kind: "area"; business: number; total: number } | null;
  }

  /** Eine Entnahme zu ihrer Ausgangsposition, mit derselben Fläche */
  const entnahme = (rate: number, net: number, parentId: number): Position => ({
    category: "privatentnahme",
    ownAccountId: null,
    taxRate: rate,
    net,
    tax: Math.round((net * rate) / 10_000),
    description: "",
    parentId,
    allocation: flaeche,
  });

  const betrieblich = (rate: number, net: number, kostenstelle: string | null): Position => ({
    category: "arbeitszimmer",
    ownAccountId: null,
    kost1Id: kostenstelle,
    taxRate: rate,
    net,
    description: `Arbeitszimmer ${rate}`,
    parentId: null,
  });

  /** Einen Beleg anlegen, füllen und buchen; die Beträge je Satz sind die Summe seiner Positionen */
  async function beleg(datum: string, positionen: Position[]) {
    fileSeq++;
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x53, fileSeq % 256, Math.floor(fileSeq / 256), 61]);
    const { id } = await documents.uploadDocument(actor, { bytes, filename: `az-zeile-${fileSeq}.jpg` });
    const jeSatz = new Map<number, { net: number; tax: number }>();
    for (const p of positionen) {
      const satz = jeSatz.get(p.taxRate) ?? { net: 0, tax: 0 };
      jeSatz.set(p.taxRate, { net: satz.net + p.net, tax: satz.tax + (p.tax ?? Math.round((p.net * p.taxRate) / 10_000)) });
    }
    await documents.updateDocument(actor, id, {
      supplierName: "Hausverwaltung Muster",
      supplierUstId: "",
      invoiceNumber: `AZ-${fileSeq}`,
      documentDate: datum,
      dueDate: null,
      category: null,
      payment: "privat",
      note: "",
      privateShare: 0,
      reverseCharge: null,
      currency: "EUR",
      exchangeRate: null,
      amounts: [...jeSatz].map(([taxRate, betrag]) => ({ taxRate, net: betrag.net, tax: betrag.tax })),
      positions: positionen,
    } as Parameters<typeof documents.updateDocument>[2]);
    await documents.bookDocument(actor, id);
    return id;
  }

  it("gibt jeder Journalzeile ihren eigenen Betrag bei gleichem Steuersatz (Kostenstellen)", async () => {
    const raumEins = await kostenstellen.createCostCenter(actor, { dimension: "kost1", code: "RAUM_EINS", name: "Raum eins" });
    const raumZwei = await kostenstellen.createCostCenter(actor, { dimension: "kost1", code: "RAUM_ZWEI", name: "Raum zwei" });
    // Zwei Positionen zu 19 % in zwei Kostenstellen: 300,00 und 200,00 betrieblich, dazu 300,00 und 200,00 privat. Das
    // Journal bucht sie als zwei Aufwandszeilen (belegbuchung.ts, „Bei gleichem Sachkonto lösen unterschiedliche
    // Kostenstellen erstmals die vorhandene Aufteilung aus“), beide tragen VSt19.
    await beleg("2025-02-10", [betrieblich(1900, 30_000, raumEins), entnahme(1900, 30_000, 1), betrieblich(1900, 20_000, raumZwei), entnahme(1900, 20_000, 3)]);

    const a = (await aufstellung.arbeitszimmerAufstellungJahr(2025))!;
    const block = a.zeitraeume[0]!;
    // Jede Zeile trägt ihre Position, nicht die Summe des Satzes (die wäre 500,00 netto und 500,00 privat je Zeile)
    expect(block.zeilen).toHaveLength(2);
    expect(block.zeilen.map((z) => [z.netto, z.steuer, z.betrieblich, z.privat]).sort((x, y) => x[0]! - y[0]!)).toEqual([
      [20_000, 3_800, 20_000, 20_000],
      [30_000, 5_700, 30_000, 30_000],
    ]);
    expect(block.summeBetrieblich).toBe(50_000);
    // 500,00 EUR privat auf dem Beleg, nicht 1.000,00 EUR
    expect(block.summePrivat).toBe(50_000);
  });

  it("behält Netto, Steuer und Privatanteil ohne Vorsteuerabzug (keineVSt)", async () => {
    // Kleinunternehmer: gebucht wird je Satz `Netto + Steuer` unter keineVSt, der Steuerschlüssel nennt keinen Satz
    await sql`update company set kleinunternehmer = true where id = 1`;
    // Ein Beleg zu 19 % und 7 %: 300,00 und 100,00 betrieblich, dazu 300,00 und 100,00 privat
    await beleg("2025-02-10", [betrieblich(1900, 30_000, null), entnahme(1900, 30_000, 1), betrieblich(700, 10_000, null), entnahme(700, 10_000, 3)]);

    const a = (await aufstellung.arbeitszimmerAufstellungJahr(2025))!;
    const block = a.zeitraeume[0]!;
    expect(block.zeilen).toHaveLength(2);
    // Ohne Vorsteuerabzug trägt die Zeile Netto und Steuer in einem Betrag; ihre Position gehört trotzdem dazu
    expect(block.zeilen.map((z) => [z.netto, z.steuer, z.betrieblich, z.privat]).sort((x, y) => x[0]! - y[0]!)).toEqual([
      [10_000, 700, 10_700, 10_000],
      [30_000, 5_700, 35_700, 30_000],
    ]);
    expect(block.summeBetrieblich).toBe(46_400);
    expect(block.summePrivat).toBe(40_000);
  });
});
