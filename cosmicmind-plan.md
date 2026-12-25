# CosmicMind — Architektur- und Implementierungsplan

> An open-source LLM-maintained wiki compiler, built on Astro.
> Working title: CosmicMind · Stand: Juni 2026 · Astro 6 · Tailwind 4 · Vercel (optional, nur im `site`-Modus)
>
> **Core principle:** The wiki is designed to be read by both humans and AI agents,
> with progressive disclosure as the central architectural idea.
>
> **Revision 2026-06-12:** In-Place-Refresh gegen den implementierten Stand —
> Scope-Datei als Stage 0, 3-stufige Progressive Disclosure (Manifest → TOC → Body),
> Headless-/Site-Modus mit gebündelter `cosmicmind.mjs` CLI, Quick-Reference- und
> Lead-Paragraph-Konvention, Contradictions Ledger, Self-Capture-Subsystem.
> Die operative Wahrheit für den Agent ist die `CLAUDE.md` im Repo-Root.
>
> **Nachtrag 2026-12-25:** Astro 7, Demo im `site`-Modus, Einstieg über `init`, Capture in einer Arbeitskopie,
> Suche und Tag-Seiten auf der Website, `check` mit Fehlern und Warnungen. Wo
> dieses Dokument davon abweicht, gilt
> `docs/superpowers/specs/2026-12-25-trust-and-first-run-design.md`.

---

## Inhaltsverzeichnis

1. [Die Idee in einem Satz](#die-idee-in-einem-satz)
2. [Das Kernprinzip: Progressive Disclosure for Machines](#das-kernprinzip-progressive-disclosure-for-machines)
3. [Die drei Schichten für drei Zielgruppen](#die-drei-schichten-für-drei-zielgruppen)
4. [Ausgangspunkt: Karpathys Konzept](#ausgangspunkt-karpathys-konzept)
5. [Die Architektur-Entscheidung](#die-architektur-entscheidung)
6. [Betriebsmodi: Headless oder Site](#betriebsmodi-headless-oder-site)
7. [Die Scope-Datei als Stage 0](#die-scope-datei-als-stage-0)
8. [Repository-Struktur](#repository-struktur)
9. [Die /raw Strategie](#die-raw-strategie)
10. [Der Tech-Stack](#der-tech-stack)
11. [Astro-Konfiguration im Detail](#astro-konfiguration-im-detail)
12. [Tailwind 4 Integration](#tailwind-4-integration)
13. [Das Manifest als KI-Index](#das-manifest-als-ki-index)
14. [Seitenkonventionen: Lead-Paragraph, Quick Reference, Contradictions Ledger](#seitenkonventionen-lead-paragraph-quick-reference-contradictions-ledger)
15. [Der RSS Feed für Menschen](#der-rss-feed-für-menschen)
16. [Der Ingest-Workflow](#der-ingest-workflow)
17. [Backlinks und Graph-View](#backlinks-und-graph-view)
18. [Markdown-Link-Handling](#markdown-link-handling)
19. [Die CLAUDE.md Schema-Datei](#die-claudemd-schema-datei)
20. [Suche mit Pagefind](#suche-mit-pagefind)
21. [Tag-System](#tag-system)
22. [Skalierung: Wie eine KI das Wiki überblickt](#skalierung-wie-eine-ki-das-wiki-überblickt)
23. [Deployment auf Vercel](#deployment-auf-vercel)
24. [Self-Capture: Sessions als Quellen](#self-capture-sessions-als-quellen)
25. [Optional: Obsidian als View-Layer](#optional-obsidian-als-view-layer)
26. [Open Source Considerations](#open-source-considerations)
27. [Was bewusst nicht enthalten ist](#was-bewusst-nicht-enthalten-ist)
28. [Roadmap der Implementierung](#roadmap-der-implementierung)

---

## Die Idee in einem Satz

Ein Verzeichnis von Markdown-Files wird vom LLM-Agent gepflegt (nach Karpathys Wiki-Pattern) und gleichzeitig direkt von Astro als statische Website gerendert — ohne Sync, ohne Symlinks, ohne doppelte Datenhaltung. Das Wiki ist dabei so strukturiert, dass sowohl Menschen als auch KI-Agenten es effizient konsumieren können.

---

## Das Kernprinzip: Progressive Disclosure for Machines

CosmicMind basiert auf einer Insight, die nach bestem Wissen bisher nirgendwo explizit umgesetzt wurde: **Progressive Disclosure — ursprünglich ein UX-Designprinzip für menschliche Nutzer — lässt sich auch für KI-Konsumenten anwenden.**

### Das Problem

Wenn eine KI ein Wiki mit 500 Artikeln durchsucht, um zu entscheiden, wie sie eine neue Quelle integrieren soll, ist der naive Ansatz: alle 500 Artikel in den Context laden. Bei durchschnittlich 2000 Wörtern pro Artikel sind das ~800.000 Tokens — weit jenseits jedes Context-Windows. Selbst bei RAG mit Embeddings bekommt die KI nur die ähnlichsten Chunks, ohne strukturelle Übersicht über das Wiki zu haben.

### Die Lösung: Drei Stufen mit zunehmender Tiefe

Statt alles auf einmal zu laden, konsumiert die KI das Wiki in drei Stufen. Jede Stufe ist ein eigenständiges Artefakt mit klar definierten Signalen, und jede Stufe ermöglicht eine Ja/Nein/Vielleicht-Entscheidung, ob die nächste Stufe geladen werden soll.

**Stufe 1 — Manifest-Scan** (~5–20% der Tokens, je nach Wiki-Größe): Die KI lädt das maschinenlesbare `manifest.json`, das *alle* Wiki-Seiten mit reichhaltigen Relevance-Signalen enthält: Titel, ID, Type, Tags, Summary, Covers, Aliases, `created`/`updated`, `word_count`, `heading_count`, `backlink_count`, `has_sources`, `publish`. Bei 500 Artikeln sind das ~40K Tokens — die KI hat die *komplette Topologie plus alle Entscheidungs-Signale* des Wikis in ihrem Arbeitsgedächtnis. Daraus entstehen 3–10 Kandidaten-Seiten.

**Stufe 2 — TOC-Consult** (`wiki/_toc.json`): Für die Kandidaten konsultiert die KI das generierte TOC-Sidecar — die Heading-Liste jeder Seite mit Anchor-Slugs (erzeugt mit `github-slugger`, in Parität zu `rehype-slug` auf der gerenderten Site). Das ist *genuin neue Information*, die nirgendwo sonst lebt: Eine Heading-Liste erlaubt es, irrelevante Kandidaten zu verwerfen oder gezielt einzelne Sections zu markieren, ohne je einen Body zu laden. Bei kleinen Wikis (<500 Seiten) lädt man `_toc.json` komplett, darüber selektiv (z.B. via `jq`).

**Stufe 3 — Body-Loading** (~2–10% der Tokens): Für die 2–5 bestätigten Seiten gibt es drei Lese-Muster, billigstes zuerst: (a) **Quick-Reference-Read** — jede `entity`/`concept`/`topic`-Seite trägt eine `## Quick Reference`-Section (5–10 Bullet-Zeilen), die sich per `Grep "^## Quick Reference" <file> -A 12` extrahieren lässt und Routine-Anfragen oft komplett beantwortet; (b) **Full-Body-Read** via `Read` — liefert Body *und* Frontmatter (inkl. der vollen `sources`-Liste) in einem Zugriff; (c) **Section-targeted Read** — über den Heading-Slug aus `_toc.json` per `Grep "^## <Heading>" <file> -A 30` nur die relevante Section.

> **Designentscheidung (revidiert):** Ein früher Entwurf sah drei Stufen vor (Manifest → Frontmatter → Body); das wurde zwischenzeitlich auf zwei reduziert, weil das Manifest alle Frontmatter-Signale bereits enthält und kein Tool "nur das Frontmatter" effizient liest. Diese Reduktion war ihrerseits ein Fehler — aber nicht, weil die Frontmatter-Stufe doch nützlich wäre: Die heutige Mittelstufe ist ein **TOC-Consult**, kein Frontmatter-Read. Heading-Listen sind echte Zusatzinformation und ermöglichen Section-Level-Filterung, die mit Manifest allein unmöglich ist. Die 3-stufige Variante (Manifest → TOC → Body) ist die korrekte.

### Die Token-Mathematik

Bei einem Wiki mit 500 Artikeln und einer typischen Ingest-Operation:

| Stufe | Was wird geladen | Tokens |
|---|---|---|
| 1 | Kompletter `manifest.json` | ~40.000 |
| 2 | `_toc.json` (komplett bei <500 Seiten, sonst selektiv pro Kandidat) | ~5.000–30.000 |
| 3 | Body (inkl. Frontmatter) von 2–3 relevanten Seiten — oft nur Quick Reference oder eine Section | ~2.000–12.000 |
| **Total** | | **~50.000–80.000** |

Das sind **~25–40% eines 200K Context-Windows** — und die TOC-Stufe amortisiert sich, weil sie Body-Reads verhindert: Kandidaten, deren Sections nicht passen, werden verworfen, bevor je ein Body geladen wird. Zum Vergleich: Der naive Ansatz wäre ~800K Tokens — jenseits jedes existierenden Windows. Der Effizienzgewinn bleibt ein Faktor >10 und wächst mit der Wiki-Größe.

### Warum das wichtig ist

Dieses Muster ist nicht nur eine Token-Optimierung. Es ist eine **strukturelle Eigenschaft des Tools**, die sich auf jede Designentscheidung auswirkt:

- Wie das Manifest generiert wird, muss die Relevance-Signal-Dichte maximieren
- Wie das Frontmatter aufgebaut ist, muss die Lücke zwischen Manifest und Body schließen
- Wie der Body geschrieben wird, muss davon ausgehen, dass er als letzte Stufe geladen wird
- Wie der Ingest-Workflow abläuft, muss den Stufen folgen

**CosmicMinds Alleinstellungsmerkmal** gegenüber anderen Astro-Starters wie Quartz oder Starlight: Diese sind für menschliche Leser optimiert und behandeln die KI-Lesbarkeit als Nebeneffekt. CosmicMind optimiert explizit für beide Zielgruppen gleichzeitig und macht aus der KI-Lesbarkeit ein First-Class-Feature.

---

## Die drei Schichten für drei Zielgruppen

Aus dem Progressive-Disclosure-Prinzip folgt eine klare Trennung der Artefakte nach Zielgruppe. Diese Trennung ist kein Detail — sie prägt die gesamte Architektur.

### Schicht 1: Der RSS-Feed — für menschliche Leser

**Zielgruppe:** Menschen, die Änderungen im Wiki verfolgen wollen. Feed-Reader wie Feedly, NetNewsWire, Inoreader. Such-Crawler, die RSS als Discovery-Mechanismus nutzen.

**Zweck:** Benachrichtigungen über neue oder aktualisierte Seiten. "Hey, es gibt was Neues, klick rüber und lies es im Browser."

**Format:** Standard RSS 2.0, gehostet unter `/rss.xml`. Klassische Felder: `title`, `link`, `pubDate`, `description`, `category`. Keine Custom-Namespaces, keine Wiki-spezifischen Felder. Jeder Reader der letzten 20 Jahre kann es konsumieren.

**Anzeige pro Eintrag:** Titel, Link, Update-Datum, Tags als Categories, ein bis zwei Sätze Beschreibung. Zweck ist die Benachrichtigung, nicht die vollständige Übersicht.

**Wichtig:** Der RSS-Feed ist *nicht* die KI-Schnittstelle. Die KI nutzt das Manifest. Zwei Artefakte, zwei Zwecke.

### Schicht 2: Das Manifest — für KI-Konsumenten

**Zielgruppe:** LLM-Agenten. Sowohl der lokale Agent, der das Wiki pflegt, als auch externe KIs, die das Wiki entdecken und durchsuchen.

**Zweck:** Vollständiger, strukturierter Index des Wikis mit reichen Relevance-Signalen. Der KI-First-Discovery-Layer.

**Format:** JSON, gehostet unter `/manifest.json`. Das gleiche File ist auch lokal verfügbar als `wiki/_manifest.json` — es dient sowohl dem Astro-Build als auch dem lokalen Ingest-Workflow. Ein File, zwei Zwecke, null Duplizierung.

**Anzeige pro Eintrag:** Titel, ID, Tags, Type, Ein-Satz-Kern (`summary`), Liste der Sub-Konzepte (`covers`), Word-Count, Backlink-Count, Timestamps. Alles, was eine KI braucht, um eine Ja/Nein/Vielleicht-Entscheidung zu treffen, ohne die eigentliche Seite zu öffnen.

**Der Unterschied zum RSS-Feed:** Während der RSS-Feed minimalistisch ist (was passt zu "Benachrichtigung"), ist das Manifest maximal reich an strukturierten Signalen (was passt zu "KI-Discovery"). Das sind fundamental verschiedene Zwecke.

### Schicht 3: Das Frontmatter — für Tools und Build-System

**Zielgruppe:** Astro beim Build, der Manifest-Generator, Pagefind für die Suche, der Backlink-Resolver, der RSS-Generator. Und die KI beim gezielten Drill-Down nach einem Manifest-Scan.

**Zweck:** Detaillierte Metadaten pro Seite, die beim Build zu anderen Artefakten verarbeitet werden (Manifest, RSS, Sitemap) und die bei der selektiven Tiefensuche durch die KI genutzt werden.

**Format:** YAML-Frontmatter in jeder Markdown-Datei. Enthält: `title`, `publish`, `tags`, `type`, `summary`, `covers`, `aliases`, `sources`, `created`, `updated`, `author`.

**Die subtile Rolle:** Das Frontmatter ist die **Quelle der Wahrheit** für alle anderen Artefakte. Der RSS-Feed wird daraus generiert, das Manifest wird daraus generiert, die Tag-Pages werden daraus generiert. Aber es ist keine Schnittstelle für primäre Konsumenten — weder Menschen noch KIs lesen Frontmatter direkt im Normalbetrieb.

### Schicht 4: Der Body — für alle

**Zielgruppe:** Menschliche Leser, die einen Artikel konsumieren wollen. Und KIs, die nach der Manifest-Analyse gezielt tiefer gehen.

**Zweck:** Der eigentliche Inhalt. Das Wissen, das das Wiki transportiert.

**Format:** Markdown, gerendert als HTML für die Website. Mit Frontmatter-Metadaten angereichert, mit Backlinks am Ende, mit Tag-Display, mit Source-Citations.

**Wichtige Eigenschaft:** Der Body wird so geschrieben, dass er *eigenständig* verständlich ist. Die KI oder der menschliche Leser kommen von außen (Link-Klick, Manifest-Drill-Down) und sollten nicht den Rest des Wikis kennen müssen, um den Body zu verstehen.

### Die Artefakt-Übersicht in tabellarischer Form

| Artefakt | Zielgruppe | Primärer Zweck | Format | Datendichte |
|---|---|---|---|---|
| `/rss.xml` | Menschen, Reader | Benachrichtigung | RSS 2.0 (XML) | Niedrig |
| `/manifest.json` | KIs, Discovery | Vollständiger Index mit Signalen | JSON | Hoch (strukturiert) |
| Frontmatter in `.md` | Build-Tools, KI-Drill-Down | Metadaten-Quelle | YAML | Maximal |
| Body in `.md` | Alle Konsumenten | Inhalt | Markdown → HTML | Variabel |

Diese Trennung ist das konzeptionelle Rückgrat von CosmicMind. Alle folgenden technischen Entscheidungen ergeben sich aus ihr.

---

## Ausgangspunkt: Karpathys Konzept

Karpathy beschreibt in seinem Gist (April 2026) ein Pattern, bei dem ein LLM nicht per RAG bei jeder Query von vorn anfängt, sondern ein **persistentes, kompoundierendes Wiki** pflegt. Drei Schichten:

1. **Raw sources** — Immutable Quellen (PDFs, Clippings, Notizen). Der Agent liest, schreibt aber nie.
2. **Wiki** — LLM-maintained Markdown-Files. Entitäten, Konzepte, Zusammenfassungen, Cross-References. Der Agent besitzt diese Schicht komplett.
3. **Schema** — Eine `CLAUDE.md` (oder `AGENTS.md`) die dem Agent erklärt, wie das Wiki strukturiert ist und welche Konventionen gelten.

Der entscheidende Unterschied zu RAG: Das Wiki ist ein Artefakt, das mit jeder Quelle und jeder Frage reicher wird. Cross-References sind schon da. Widersprüche schon markiert. Die Synthese spiegelt bereits alles wider, was ingestet wurde.

**Was Karpathy nicht behandelt:** Wie man dieses Wiki nach außen sichtbar macht. Sein Setup ist privat, lokal, mit Obsidian als Viewer. Genau hier setzt dieser Plan an.

---

## Die Architektur-Entscheidung

### Die Versuchung: Vier Ebenen

Der naheliegende Reflex wäre, eine vierte Ebene "Public Site" hinzuzufügen — das Wiki bleibt privat, eine separate Astro-Site rendert eine kuratierte Auswahl. Das bedeutet aber: Sync-Skripte, doppelte Dateien, zwei Sources of Truth.

### Die bessere Lösung: Drei Ebenen, ein Verzeichnis

Astro 5+ kann Content Collections aus beliebigen Filesystem-Pfaden lesen — auch von außerhalb des `src/` Verzeichnisses. Das ändert alles.

**Die Astro Content Collection IST das Wiki.** Kein Sync. Kein Symlink. Der Astro-Build liest direkt aus `wiki/`, das nebenan im Repo liegt. Die "Site" ist kein eigener Architektur-Layer mehr, sondern nur noch ein Renderer — auf der gleichen konzeptionellen Ebene wie Obsidian.

### Was die Trennung public/private leistet

Statt zwei Verzeichnisse zu haben, regelt ein **Frontmatter-Flag** (`publish: true|false`) pro Seite, ob sie auf der Site landet. Der Agent setzt standardmäßig `publish: false`. Du oder der Agent markieren Seiten explizit als published.

**Vorteil:** Drafts und finale Inhalte leben im selben Wiki, Backlinks funktionieren über die Grenze hinweg, der Agent kann beim Linting prüfen, ob eine published Seite auf nicht-published Seiten verweist.

**Zwei spätere Präzisierungen:**

1. **Auto-Publish-Override (Projekt-Policy, nur `site`-Modus):** Der Projekt-Owner kann festlegen, dass neue/aktualisierte Seiten automatisch `publish: true` bekommen, sobald *alle* Publishing-Regeln erfüllt sind (echter Inhalt, mindestens eine Source, keine broken Links, keine sensiblen Daten). Der Override entfernt nur den manuellen Bestätigungs-Schritt, nie die Checks. Scheitert eine Regel, bleibt die Seite Draft und der Agent nennt den Grund.
2. **Im `headless`-Modus ist das `publish`-Flag inert** (siehe nächste Sektion) — es gibt keinen Renderer, also keine Publish/Draft-Unterscheidung.

---

## Betriebsmodi: Headless oder Site

CosmicMind läuft in einem von zwei Modi, deklariert in `cosmicmind.config.json` im Repo-Root:

```json
{
  "mode": "headless",
  "paths": { "wiki": "wiki", "raw": "raw" },
  "site": { "enabled": false }
}
```

**`headless` (Default, auch wenn die Config fehlt):** Es gibt keine Website. Das Wiki ist eine interne, einbettbare Dokumentationsschicht — z.B. als Wissens-Layer in einem bestehenden Projekt-Repo. Das `publish`-Flag und alle Publishing-Regeln sind **inert**. Die Sidecars (`_manifest.json`, `_backlinks.json`, `_toc.json`) werden trotzdem generiert: Sie existieren für den **Agent**, nicht für einen Renderer. Link-Integrität bleibt relevant (ein kaputter Cross-Link ist ein echter Doku-Defekt).

**`site`:** Der Astro-Delivery-Layer ist aktiv. Publishing-Regeln, Stage 5 des Ingest-Workflows und der öffentliche `/manifest.json`-Endpoint gelten wie beschrieben.

**Der Wechsel headless → site** ist ein einziger Befehl: `npm run add-site`. Er flippt die Config auf `site`-Modus, setzt `publish: true` auf jede Seite (Veröffentlichung ist der Zweck des Wechsels), führt einen nicht-blockierenden Health-Check aus (warnt vor broken Links / fehlenden Sources), regeneriert die Sidecars und druckt die Astro-Install-Kommandos.

**Die gebündelte CLI:** Alle Agent-seitigen Operationen laufen über `cosmicmind.mjs` — ein per esbuild aus `scripts/cli.ts` gebautes, **zero-dependency** Single-File-Bundle (`npm run build:cli` regeneriert es; es ist via `.gitattributes` als `linguist-generated` markiert und wird nie von Hand editiert). Subcommands: `manifest` (Sidecars regenerieren), `check` (Health-/Broken-Link-Check), `add-site` (Modus-Wechsel), `capture` (siehe Self-Capture-Sektion). Der Agent braucht damit **keine npm-Dependencies**, um das Wiki zu pflegen — `node cosmicmind.mjs manifest` läuft überall, wo Node 22+ installiert ist. Die `npm run`-Scripts im Root sind dünne Wrapper darum.

Progressive Disclosure ist **modus-unabhängig** — die drei Stufen gelten in beiden Modi gleich.

---

## Die Scope-Datei als Stage 0

Bevor der Agent *irgendetwas* tut — vor dem Manifest, vor dem Inbox-Scan, vor jeder Spinoff-Entscheidung — liest er `wiki/_scope.md`. Diese **human-authored** Datei (YAML-Frontmatter + Markdown-Body, wie Wiki-Seiten, aber per Underscore-Präfix von der Content Collection ausgeschlossen) ist die Antwort auf "Wofür ist dieses Wiki?":

- **Titel und Subject** des Wikis (der Generator injiziert sie als `site.title`/`site.subject` ins Manifest — Site-Titel ist damit eine Ein-Zeilen-Änderung in `_scope.md`, nicht hardcoded im Layout)
- **Granularitäts-Policy** (`catalog` vs. `aggressive` vs. custom): Dasselbe Quellmaterial produziert unter verschiedenen Scopes völlig verschiedene Wikis — eine aggressive Split-Policy macht aus einem Film 5+ Seiten, eine Catalog-Policy eine Zeile
- **`default_types`**: welcher Page-Type für welche Art neuen Contents
- **`spinoff_rules`**: wann eine neue Seite entsteht vs. eine bestehende wächst
- **`in_scope` / `out_of_scope`**-Beispiele und die **`on_out_of_scope`-Policy** (`ask_user` / `drop` / `park_in_drafts`)
- **`tag_namespace_hint`**: bevorzugte Tags für dieses Wiki
- **`lead_paragraph_principle`** (siehe Seitenkonventionen)

**Warum first-class:** Ohne deklarierten Scope muss der Agent bei jedem Ingest die Granularität raten, und der Nutzer hat keinen Hebel, wenn er falsch rät. Mit Scope-Datei ist jede Ambiguität ("soll das eine eigene Seite werden?", "gehört diese Quelle überhaupt hierher?") auf eine einzige Quelle der Wahrheit zurückführbar. Fehlt `_scope.md`, gilt das Wiki als "experimentell / ohne festes Subject" und der Agent fragt den Nutzer.

Scope-Änderungen aktualisieren bestehende Seiten **nicht** automatisch — der Agent identifiziert Borderline-Seiten und wartet auf Anweisungen. Destruktive Operationen sind opt-in.

---

## Repository-Struktur

```
cosmicmind/
│
├── raw/                          # Immutable agent inputs
│   ├── inbox/                    # Neue, noch nicht verarbeitete Quellen
│   ├── processed/                # Vom Agent verarbeitete Quellen (flach oder YYYY/MM/)
│   └── README.md                 # Hinweise zu /raw
│
├── wiki/                         # LLM-maintained — IST die Astro Collection
│   ├── entities/                 # Wikipedia-style: Personen, Orte, Dinge
│   ├── concepts/                 # Abstrakte Ideen, Theorien
│   ├── topics/                   # Thematische Übersichten
│   ├── notes/                    # Persönliche Notizen, Drafts
│   ├── assets/                   # Bilder (vom Agent heruntergeladen)
│   ├── _scope.md                 # Human-authored: Wiki-Scope (Stage 0)
│   ├── _contradictions.md        # Authored: Ledger für Fakten-Konflikte
│   ├── _manifest.json            # Generiert: KI-Discovery-Index
│   ├── _backlinks.json           # Generiert: volle Backlink-Map
│   ├── _toc.json                 # Generiert: Heading-Index pro Seite (PD Stage 2)
│   └── log.md                    # Karpathys chronologisches Log
│
├── site/                         # Astro 6 Projekt (nur im site-Modus aktiv)
│   ├── src/
│   │   ├── content.config.ts     # loader: glob({ base: "../wiki" })
│   │   ├── layouts/
│   │   │   ├── Base.astro        # HTML-Skelett, Tailwind-Import
│   │   │   └── Wiki.astro        # Wiki-Seite mit Backlinks-Section
│   │   ├── components/
│   │   │   ├── Backlinks.astro
│   │   │   ├── GraphView.astro
│   │   │   ├── Search.astro
│   │   │   └── TagList.astro
│   │   ├── pages/
│   │   │   ├── index.astro       # Homepage
│   │   │   ├── all.astro         # Liste aller Seiten
│   │   │   ├── tags/
│   │   │   │   ├── index.astro
│   │   │   │   └── [tag].astro
│   │   │   ├── graph.astro       # Vollbild Graph-View
│   │   │   ├── rss.xml.ts        # RSS Feed für Menschen
│   │   │   ├── manifest.json.ts  # KI-Index (liest wiki/_manifest.json)
│   │   │   └── [...slug].astro   # Dynamisch aus wiki/
│   │   ├── lib/
│   │   │   ├── backlinks.ts
│   │   │   ├── graph.ts
│   │   │   └── slug.ts
│   │   └── styles/
│   │       └── global.css        # @import "tailwindcss"
│   ├── public/
│   │   └── favicon.svg
│   ├── astro.config.mjs
│   ├── package.json
│   └── tsconfig.json
│
├── scripts/                      # CLI-Quellcode (TypeScript)
│   ├── cli.ts                    # Entry: manifest | check | add-site | capture
│   ├── build-cli.mjs             # esbuild-Bundling → cosmicmind.mjs
│   ├── run-mode.mjs              # dev/build-Wrapper, modus-bewusst
│   └── lib/                      # manifest, check, add-site, capture, config, …
│
├── tests/                        # node --test Suite für die CLI
│
├── cosmicmind.config.json        # Betriebsmodus: headless | site
├── cosmicmind.mjs                # Generiert: zero-dep CLI-Bundle (nie hand-editieren)
├── capture-contract.md           # Prompt-Kontrakt für den Capture-Agent
├── CLAUDE.md                     # Schema für den Agent, mit Ingest-Workflow
├── README.md                     # Project-Doku
├── LICENSE                       # MIT
├── .gitignore                    # Mit /raw-Hinweis
├── .vercelignore                 # Schließt /raw vom Deploy aus
├── vercel.json                   # Build-Config für Vercel (site-Modus)
└── package.json                  # Workspace root
```

### Die vereinfachte /raw Struktur

Nach intensivem Nachdenken wurde die ursprüngliche Aufteilung in `articles/`, `papers/`, `clippings/` zugunsten einer **radikalen Vereinfachung** aufgegeben:

```
raw/
├── inbox/        # Neues, noch nicht verarbeitet
└── processed/    # Vom Agent verarbeitet, Historie
```

**Begründung:** Die Vorab-Kategorisierung nach Dateityp war künstlich. Du weißt nicht, was kommt — eine URL, ein PDF, ein Screenshot, ein Excel-Export, eine Audio-Transkription. Alle durchlaufen denselben Workflow: landen in `inbox/`, werden vom Agent verarbeitet, wandern nach `processed/`.

**Zum Umgang mit `processed/`:** Bei einem wachsenden Wiki kann der Ordner unübersichtlich werden. Der Agent entscheidet dynamisch: wenn `processed/` mehr als 100 Dateien enthält, schlägt er eine Reorganisation nach `YYYY/MM/` vor. Keine harte Regel, sondern Vorschlag beim nächsten Ingest.

**Optional: Companion-Metadaten.** Der Agent darf bei der Verarbeitung eine `raw/processed/YYYY-MM-original-filename.meta.json` Datei schreiben, die festhält, *was* extrahiert wurde und welche Wiki-Seiten berührt wurden. Das ist für Debugging und Nachvollziehbarkeit nützlich, aber nicht zwingend.

### Die zwei `package.json` Files

Du wirst im Repo zwei `package.json` Files finden, was zunächst verwirrend wirken kann. Die Trennung ist bewusst:

**`package.json` im Repo-Root** enthält:
- Dünne Wrapper um die gebündelte CLI: `npm run manifest` / `check` / `add-site` rufen `node cosmicmind.mjs <cmd>` auf
- `npm run build:cli` (esbuild-Bundling von `scripts/cli.ts` → `cosmicmind.mjs`) und `npm run verify:bundle`
- Modus-bewusste Wrapper für den Astro-Build (`npm run dev`, `npm run build` via `scripts/run-mode.mjs`)
- Nur Dev-Dependencies fürs Bauen und Testen der CLI (esbuild, tsx) — das *Ausführen* der CLI braucht keine einzige Dependency
- Keine Astro- oder Tailwind-Abhängigkeiten

**`site/package.json`** enthält:
- Alle Astro- und Tailwind-Dependencies
- Die `site/`-spezifischen Build-Scripts
- Pagefind für die Suche
- `@astrojs/rss` für den RSS-Feed

Diese Trennung hat zwei Vorteile: Erstens muss der Agent nicht die ~300MB Astro-Dependencies installieren, nur um das Manifest zu regenerieren. Zweitens ist klar, welche Tools zu welcher Schicht gehören — das Manifest-Tooling gehört zum Wiki-Layer (Root), das Rendering-Tooling zum Site-Layer (`site/`).

**Alternative:** Wenn dir zwei `package.json` Files zu viel sind, kannst du alles in eine einzige im Root legen und `site/` als reines Content-Verzeichnis ohne eigene dependencies führen. Das funktioniert auch, ist aber weniger klar getrennt. Für v0.1 bleiben wir bei der Zwei-Package-Struktur als Default.

### Warum alles in einem Repo

Ein Repo, ein Commit, ein Deploy. Wiki und Site sind nicht zu trennen — die Site ist nur die externe Sicht auf das Wiki. Git versioniert beides zusammen. CI/CD (Vercel) hat eine einzige Source of Truth.

---

## Die /raw Strategie

Der `/raw` Ordner enthält die Originalquellen, aus denen der Agent das Wiki kompiliert. Drei Optionen wie du damit umgehst:

### Option A: Default — Mit Git versioniert, nicht auf Vercel

**Standard-Empfehlung.** Quellen sind durch Git gesichert und auf allen deinen Geräten verfügbar, aber Vercel ignoriert sie via `.vercelignore`.

```
# .vercelignore
raw/
```

**Wann?** Für die meisten Fälle. Du willst Backup, Cross-Device-Sync und Versionsgeschichte deiner Quellen, aber sie sollen nicht im Web-Build landen.

### Option B: Komplett aus Git ausgeschlossen

Wenn deine Quellen sehr groß sind (>1GB), urheberrechtlich heikel oder hochpersönlich.

```
# .gitignore
raw/
```

**Wann?** Bei großen PDF-Sammlungen, lizenzrechtlich problematischen Materialien oder privaten Notizen, die nirgendwo hochgeladen werden sollen. Du musst dann selbst für Backup sorgen (z.B. iCloud, Dropbox, externes Laufwerk).

### Option C: Public, alles transparent

Wenn dein Wiki ein "Working in Public"-Projekt ist, etwa Forschung mit offenen Quellen.

```
# .vercelignore
# (raw/ Eintrag entfernt)
```

**Wann?** Wenn du transparent zeigen willst, auf welchen Quellen dein Wiki basiert. Die Quellen sind dann auch über die deployed Site referenzierbar.

### Bonus: Vercel Build Skipping

Selbst wenn `/raw` zu Git committet wird, lohnt es sich, Vercel-Builds zu überspringen, wenn nur Quellen geändert wurden (kein Site-Rebuild nötig). Dafür im Vercel Dashboard unter "Settings → Git → Ignored Build Step":

```bash
git diff HEAD^ HEAD --quiet ':!./raw'
```

Vercel führt den Build nur aus, wenn außerhalb von `/raw` Änderungen waren. Spart Build-Minuten.

---

## Der Tech-Stack

| Schicht | Tool | Version | Begründung |
|---------|------|---------|------------|
| Static Site Generator | Astro | 6.x | Markdown-First, Content Collections, schnell |
| Styling | Tailwind CSS | 4.x | Vite-Plugin, CSS-First Config |
| Schema-Validierung | Zod | 4.x | Astro 6 hat auf Zod 4 geupgradet |
| Suche | Pagefind | 1.x | Client-Side, Markdown-aware, kein Server |
| Graph-Rendering | Cytoscape.js | 3.x | Performant, viele Layouts, gut dokumentiert |
| RSS-Feeds | @astrojs/rss | 4.x | Offizielles Package, native Content-Collection-Integration |
| Heading-Slugs | github-slugger | 2.x | `_toc.json`-Anchors in Parität mit `rehype-slug` auf der Site |
| CLI-Bundling | esbuild | 0.24+ | Bündelt `scripts/cli.ts` zum zero-dep `cosmicmind.mjs` |
| Hosting | Vercel | — | Git-Integration, schnelle Deploys (nur `site`-Modus) |
| Runtime | Node.js | 22+ | Astro 6 Anforderung; reicht allein für die headless CLI |

### Begründung der wichtigen Entscheidungen

**Astro 6, nicht 5:** Astro 6 hat Live Content Collections stabilisiert, einen redesignten Dev-Server, CSP-Support und arbeitet mit Vite's Environment API. Performance-Verbesserungen sind in 5 schon enthalten (5x schnellere Markdown-Builds).

**Zod-4-Migration (wichtig beim Schreiben von `content.config.ts`):** Astro 6 hat auf Zod 4 geupgradet. Einige String-Format-Validatoren wurden zu Top-Level-Funktionen umbenannt:

- `z.string().url()` → `z.url()`
- `z.string().email()` → `z.email()`
- `z.string().uuid()` → `z.uuid()`
- `z.string().datetime()` → `z.iso.datetime()`

Die Schema-Snippets im Plan nutzen stellenweise noch die alte `z.string().foo()`-Form aus Zod 3. Beim Implementieren also entweder auf die Top-Level-Variante migrieren oder die Astro-v6-Upgrade-Notes vor dem Schreiben konsultieren. Der `z.coerce.date()`-Aufruf funktioniert in beiden Zod-Versionen und bleibt stabil.

**Tailwind 4 als Vite-Plugin, nicht als Astro-Integration:** Die alte `@astrojs/tailwind` Integration ist deprecated. Tailwind 4 läuft als reines Vite-Plugin (`@tailwindcss/vite`), was schneller und wartungsärmer ist. Tailwind 4 ist außerdem CSS-First — keine `tailwind.config.js` mehr nötig, alles wird im CSS via `@theme` definiert.

**Pagefind statt Algolia oder ähnlichem:** Statisches Wiki braucht keine externe Such-Infrastruktur. Pagefind indiziert den Build-Output, läuft komplett im Browser, kostet nichts.

**Cytoscape.js statt D3 für die Graph-View:** Cytoscape ist auf Graphen spezialisiert, hat fertige Layouts (force-directed, hierarchisch, kreisförmig), bessere Performance bei vielen Knoten.

---

## Astro-Konfiguration im Detail

### `site/src/content.config.ts`

```ts
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';  // Astro 6: aus astro/zod, nicht astro:content

// Schema für Source-Citations (für type-safe sources array)
const sourceSchema = z.object({
  type: z.enum(['url', 'paper', 'book', 'local', 'video', 'other']).optional(),
  title: z.string(),
  url: z.url().optional(),  // Zod 4: z.url() statt z.string().url()
  authors: z.array(z.string()).optional(),
  year: z.number().optional(),
  accessed: z.coerce.date().optional(),
  local_id: z.string().optional(),  // Referenz zu raw/processed/
  doi: z.string().optional(),
  isbn: z.string().optional(),
});

const wiki = defineCollection({
  loader: glob({
    // Exclude `log.md` (append-only human log without frontmatter) and any
    // file starting with an underscore (auto-generated files like
    // `_manifest.json` live here too but match .md-only patterns anyway).
    pattern: ["**/*.md", "!log.md", "!_*.md", "!**/_*.md"],
    base: "../wiki",  // Relativ zum site/ Projekt-Root, nicht zu src/
  }),
  schema: z.object({
    // Core identifying fields
    title: z.string(),
    publish: z.boolean().default(false),
    type: z.enum(['entity', 'concept', 'topic', 'note']).optional(),
    
    // Discovery signals (für Manifest und Feed)
    tags: z.array(z.string()).optional(),
    summary: z.string().max(200).optional(),  // Ein Satz, max 200 Zeichen
    covers: z.array(z.string()).optional(),   // Sub-Konzepte dieser Seite
    aliases: z.array(z.string()).optional(),
    
    // Temporal metadata
    created: z.coerce.date().optional(),
    updated: z.coerce.date().optional(),
    
    // Attribution
    author: z.string().optional(),
    sources: z.array(sourceSchema).optional(),
  }),
});

export const collections = { wiki };
```

### Das erweiterte Frontmatter-Beispiel

Ein konkretes Beispiel, wie eine Wiki-Seite aussieht:

```markdown
---
title: "Transformer Architecture"
publish: true
type: concept
tags: [machine-learning, architecture, attention]
summary: "Self-attention neural network, foundation of modern LLMs"
covers: [encoder-decoder, multi-head-attention, positional-encoding, layer-normalization]
aliases: ["Transformer", "Vaswani Architecture"]
created: 2026-02-01
updated: 2026-03-22
sources:
  - type: paper
    title: "Attention Is All You Need"
    authors: ["Vaswani, A.", "Shazeer, N.", "Parmar, N."]
    year: 2017
    url: "https://arxiv.org/abs/1706.03762"
    doi: "10.48550/arXiv.1706.03762"
    local_id: "raw/processed/2026-02-01-vaswani-attention.pdf"
    accessed: 2026-02-01
  - type: url
    title: "The Illustrated Transformer"
    url: "https://jalammar.github.io/illustrated-transformer/"
    authors: ["Alammar, J."]
    accessed: 2026-02-03
---

The Transformer architecture, introduced by Vaswani et al. in 2017, represents 
a fundamental shift in how neural networks process sequential data...
```

**Die neuen Felder im Detail:**

- **`summary`** (max 200 Zeichen): Der Ein-Satz-Kern der Seite. Wird im Manifest und im RSS-Feed verwendet. Muss die Seite für einen uninformierten Leser in einem Satz verständlich machen.
- **`covers`**: Liste der Sub-Konzepte, die die Seite behandelt. Im Gegensatz zu `tags` (globale Kategorien) sind `covers` lokale Sub-Konzepte, die nicht im globalen Tag-Vokabular existieren müssen. Sie bieten feinkörnige Match-Signale für die KI, ohne das Tag-System zu überfrachten.
- **`sources`**: Strukturierte Quellen-Citations mit optionalem Verweis auf `raw/processed/` Dateien. Ermöglicht BibTeX-Export, SEO-Schema-Markup und Nachverfolgbarkeit.

### `site/src/pages/[...slug].astro`

```astro
---
import { getCollection, render } from 'astro:content';
import Wiki from '../layouts/Wiki.astro';

export async function getStaticPaths() {
  // Nur publizierte Seiten werden gerendert
  const entries = await getCollection('wiki', 
    (entry) => entry.data.publish === true
  );
  return entries.map(entry => ({
    params: { slug: entry.id },
    props: { entry },
  }));
}

const { entry } = Astro.props;
const { Content } = await render(entry);
---
<Wiki entry={entry}>
  <Content />
</Wiki>
```

### `site/astro.config.mjs`

```js
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import rehypeSlug from 'rehype-slug';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';

export default defineConfig({
  site: 'https://your-wiki.vercel.app',
  vite: {
    plugins: [tailwindcss()],
  },
  markdown: {
    remarkPlugins: [
      // Custom plugin: rewrite ./page.md → /page (siehe unten)
    ],
    rehypePlugins: [
      rehypeSlug,
      [rehypeAutolinkHeadings, { behavior: 'wrap' }],
    ],
    shikiConfig: {
      theme: 'github-dark-dimmed',
      wrap: true,
    },
  },
});
```

---

## Tailwind 4 Integration

Tailwind 4 läuft fundamental anders als Tailwind 3. Statt einer `tailwind.config.js` wird alles im CSS deklariert.

### Installation

```bash
cd site
npm install tailwindcss @tailwindcss/vite
```

### `site/src/styles/global.css`

```css
@import "tailwindcss";

/* Optional: Typography Plugin für Markdown-Content */
@plugin "@tailwindcss/typography";

/* Design Tokens — alles im CSS, keine JS-Config mehr */
@theme {
  --color-brand-50: oklch(0.97 0.02 240);
  --color-brand-500: oklch(0.62 0.18 240);
  --color-brand-900: oklch(0.25 0.10 240);
  
  --font-display: "Inter Variable", sans-serif;
  --font-mono: "JetBrains Mono", monospace;
  
  --breakpoint-3xl: 120rem;
}

/* Wiki-spezifische Custom Components */
@layer components {
  .wiki-link {
    @apply text-brand-500 underline decoration-1 underline-offset-2 
           hover:decoration-2 hover:text-brand-900;
  }
  
  .wiki-link-broken {
    @apply text-red-400 line-through;
  }
  
  .backlink-card {
    @apply rounded-lg border border-gray-200 p-3 hover:bg-gray-50 
           transition-colors;
  }
}
```

### Im Layout einbinden

```astro
---
// site/src/layouts/Base.astro
import '../styles/global.css';
const { title } = Astro.props;
---
<!doctype html>
<html lang="de">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width" />
    <title>{title}</title>
  </head>
  <body class="bg-white text-gray-900 font-display">
    <slot />
  </body>
</html>
```

---

## Das Manifest als KI-Index

Das `manifest.json` ist das **primäre Discovery-Artefakt für KI-Konsumenten**. Es konsolidiert zwei zuvor getrennte Konzepte: den Skalierungs-Index für den lokalen Agent und den öffentlichen KI-lesbaren Site-Index. Ein File, zwei Zwecke.

Der Generator (`cosmicmind manifest`) erzeugt es zusammen mit zwei Geschwister-Artefakten: `wiki/_backlinks.json` (volle Backlink-Map, siehe Backlinks-Sektion) und `wiki/_toc.json` (Heading-Index pro Seite mit Anchor-Slugs — die Datenbasis für Progressive Disclosure Stage 2 *und* die TOC-Sidebar der Site). Der `site.title`/`site.subject`-Block stammt aus `wiki/_scope.md` — der Generator liest die Scope-Datei und injiziert Titel, Subject und die strukturierten Scope-Regeln ins Manifest, sodass Layouts und RSS den Titel nie hardcoden müssen.

### Warum nicht "Feed"?

Das Manifest ist kein Feed im klassischen Sinn. Ein Feed ist ein Stream von Updates, zeitlich sortiert, für Reader die Benachrichtigungen wollen. Das Manifest ist ein **kompletter Site-Index** — eine Momentaufnahme aller Wiki-Seiten mit ihren Metadaten, optimiert für Discovery und Relevance-Matching.

Die Analogie zu Wikipedia: Wikipedia hat einen RSS-Feed für "Recent Changes" und einen Datenbank-Dump für Maschinen. Das sind zwei Artefakte mit zwei Zwecken, nicht Duplikate voneinander. CosmicMind folgt demselben Muster.

### Format und Struktur

```json
{
  "$schema": "https://cosmicmind-wiki.vercel.app/manifest.schema.json",
  "generated": "2026-04-07T14:30:00Z",
  "site": {
    "title": "My Knowledge Base",
    "description": "A CosmicMind-powered wiki",
    "url": "https://example.com"
  },
  "stats": {
    "total_pages": 247,
    "published": 192,
    "drafts": 55,
    "total_words": 187320,
    "tag_count": 47
  },
  "pages": [
    {
      "id": "concepts/transformer-architecture",
      "title": "Transformer Architecture",
      "type": "concept",
      "tags": ["machine-learning", "architecture", "attention"],
      "summary": "Self-attention neural network, foundation of modern LLMs",
      "covers": ["encoder-decoder", "multi-head-attention", "positional-encoding"],
      "aliases": ["Transformer", "Vaswani Architecture"],
      "updated": "2026-03-22",
      "word_count": 3200,
      "heading_count": 9,
      "backlink_count": 43,
      "has_sources": true,
      "publish": true
    },
    {
      "id": "entities/andrej-karpathy",
      "title": "Andrej Karpathy",
      "type": "entity",
      "tags": ["ai", "llm-research", "education"],
      "summary": "AI researcher, former Tesla AI director, founder of Eureka Labs",
      "covers": ["tesla-autopilot", "openai-founding", "cs231n"],
      "updated": "2026-04-05",
      "word_count": 1840,
      "heading_count": 6,
      "backlink_count": 17,
      "has_sources": true,
      "publish": true
    },
    {
      "id": "notes/draft-on-moe",
      "title": "Draft: Mixture-of-Experts Notes",
      "type": "note",
      "tags": ["machine-learning", "architecture"],
      "summary": "Work-in-progress notes on sparse MoE layers",
      "updated": "2026-04-01",
      "word_count": 420,
      "heading_count": 1,
      "backlink_count": 0,
      "has_sources": false,
      "publish": false
    }
  ],
  "tags": {
    "machine-learning": { 
      "count": 47, 
      "related": ["ai", "neural-networks", "architecture", "deep-learning"] 
    },
    "infrastructure": { 
      "count": 28, 
      "related": ["devops", "self-hosted", "docker", "kubernetes"] 
    }
  }
}
```

### Die Felder pro Eintrag im Detail

**Identifying**: `id` (Pfad ohne `.md`), `title`, `type` (entity/concept/topic/note)

**Discovery Signals** (das Herzstück für Progressive Disclosure):
- `tags`: Globale Kategorien (2-4 pro Seite)
- `summary`: Ein Satz, 10-15 Wörter, der Kern der Seite
- `covers`: Lokale Sub-Konzepte (typischerweise 3-8)
- `aliases`: Alternative Namen, für Name-Matching

**Temporal**: `updated` (für "was hat sich geändert"-Queries)

**Importance Signals**:
- `word_count`: Indikator für Tiefe (Stub vs tiefer Artikel)
- `heading_count`: billiger Tiefen-Indikator (~5 Tokens pro Eintrag) — 0–2 Headings = Stub/Kurznotiz, 8+ = Deep-Dive, dessen TOC sich in Stage 2 lohnt
- `backlink_count`: Indikator für Zentralität im Wiki

**Boolean Flags**:
- `has_sources` (ja/nein — für die KI ist oft interessant, ob eine Seite mit Citations belegt ist)
- `publish` (ja/nein — nur im lokalen `wiki/_manifest.json` relevant; die öffentliche Version filtert Drafts weg und strippt das Feld selbst, siehe "Öffentlich vs Intern")

### Was bewusst NICHT im Manifest steht

- **Keine Body-Texte.** Der Body kommt erst in Stufe 2 des Progressive Disclosure.
- **Keine vollen Source-Citations.** Nur das Flag `has_sources`. Wenn die KI die Quellen braucht, lädt sie das Frontmatter.
- **Keine Backlink-Details.** Nur der Count. Die Liste der verlinkenden Seiten ist zu teuer im Manifest und wird on-demand beim Body-Loading gerendert.
- **Keine drafts-Details für die öffentliche Version.** Das öffentliche `/manifest.json` enthält nur published Pages. Die interne `wiki/_manifest.json` Datei enthält auch drafts für den lokalen Agent.

### Öffentlich vs Intern

Das Manifest existiert in zwei Varianten (die öffentliche nur im `site`-Modus — im `headless`-Modus gibt es ausschließlich das lokale `wiki/_manifest.json`):

**`wiki/_manifest.json`** (lokal, im Repo): Enthält alle Seiten, auch drafts. Wird beim Build generiert und auch vom lokalen Agent bei Ingest-Operationen gelesen.

**`https://your-wiki.com/manifest.json`** (öffentlich, deployed): Enthält nur published Pages. Wird von Astro beim Build aus der lokalen Datei gefiltert.

```ts
// site/src/pages/manifest.json.ts
import type { APIRoute } from 'astro';
// Static JSON import: Vite resolves this path at build time and inlines the
// data, so the runtime needs no file I/O and there are no `import.meta.url`
// traps (bundled output lives elsewhere than the source file).
// The file must exist at build time — run `npm run manifest` first.
import fullManifest from '../../../wiki/_manifest.json';

type ManifestPage = {
  id: string;
  title: string;
  type?: string;
  tags?: string[];
  summary?: string;
  covers?: string[];
  aliases?: string[];
  created?: string;
  updated?: string;
  word_count: number;
  backlink_count: number;
  has_sources: boolean;
  publish: boolean;
};

export const GET: APIRoute = () => {
  const pages: ManifestPage[] = fullManifest.pages as ManifestPage[];

  // Filter: only published pages for the public version, and strip the
  // `publish` flag itself — it would always be true on the public side.
  const publicPages = pages
    .filter((p) => p.publish === true)
    .map(({ publish: _publish, ...rest }) => rest);

  const publicManifest = {
    $schema: fullManifest.$schema,
    generated: fullManifest.generated,
    site: fullManifest.site,
    stats: {
      total_pages: publicPages.length,
      total_words: publicPages.reduce((sum, p) => sum + p.word_count, 0),
      tag_count: fullManifest.stats.tag_count,
    },
    pages: publicPages,
    tags: fullManifest.tags,
  };

  return new Response(JSON.stringify(publicManifest, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
```

> **Warum statischer JSON-Import?** Der naheliegende Ansatz `fileURLToPath(new URL('...', import.meta.url))` **funktioniert im Astro-Build nicht**, weil das gebündelte Endpoint-File im Build-Output unter `site/dist/.prerender/chunks/` landet — `import.meta.url` zeigt also nicht auf den Source-Pfad. Ein statischer Import ist zuverlässiger und spart Runtime-I/O. Nachteil: der Generator MUSS vor dem Astro-Build laufen (das ist ohnehin Standard via `npm run build` in der Root).

### Der Generator

Das Manifest wird vom zentralen Generator erzeugt — heute `scripts/lib/manifest.ts`, gebündelt in die zero-dep CLI und aufgerufen als `node cosmicmind.mjs manifest` (Wrapper: `npm run manifest`); ursprünglich als Standalone-Skript `scripts/generate-manifest.ts` spezifiziert. Der Generator hat zwei Aufruf-Kontexte:

1. **Vom Agent vor jedem Ingest**: `npm run manifest` — damit der Agent die frische Topologie kennt
2. **Von Astro beim Build**: Als `prebuild` Hook in `package.json`

Das stellt sicher, dass das Manifest nie veraltet ist, egal ob der Agent gerade arbeitet oder Vercel gerade deployed.

#### Die Implementierung

```ts
// scripts/generate-manifest.ts
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import matter from 'gray-matter';

const WIKI_DIR = './wiki';
const MANIFEST_PATH = './wiki/_manifest.json';
const BACKLINKS_PATH = './wiki/_backlinks.json';

type PageEntry = {
  id: string;
  title: string;
  type?: string;
  tags?: string[];
  summary?: string;
  covers?: string[];
  aliases?: string[];
  created?: string;
  updated?: string;
  word_count: number;
  backlink_count: number;
  has_sources: boolean;
  publish: boolean;
};

async function walkMarkdownFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    // Ignore hidden files, auto-generated files, and assets
    if (entry.name.startsWith('_') || entry.name.startsWith('.')) continue;
    if (entry.name === 'assets') continue;
    
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await walkMarkdownFiles(fullPath));
    } else if (entry.name.endsWith('.md')) {
      files.push(fullPath);
    }
  }
  return files;
}

function normalizePath(linkPath: string, currentId: string): string {
  let cleaned = linkPath.replace(/\.md$/, '').replace(/^\.\//, '');
  if (!cleaned.startsWith('/')) {
    const currentDir = currentId.split('/').slice(0, -1).join('/');
    cleaned = currentDir ? `${currentDir}/${cleaned}` : cleaned;
  }
  return cleaned.replace(/^\//, '');
}

async function generateManifest() {
  const files = await walkMarkdownFiles(WIKI_DIR);
  const pages: PageEntry[] = [];
  const allLinks: Map<string, Set<string>> = new Map();
  const tagCounts: Map<string, number> = new Map();
  
  // Pass 1: Read all files, collect frontmatter + links + tags
  for (const file of files) {
    const content = await readFile(file, 'utf-8');
    const { data, content: body } = matter(content);
    const id = relative(WIKI_DIR, file).replace(/\.md$/, '');
    
    // Extract links for backlink count
    const linkPattern = /\[([^\]]+)\]\((\.?\/?[^)]+\.md)\)/g;
    const matches = [...body.matchAll(linkPattern)];
    for (const [, , target] of matches) {
      const targetId = normalizePath(target, id);
      if (!allLinks.has(targetId)) allLinks.set(targetId, new Set());
      allLinks.get(targetId)!.add(id);
    }
    
    // Count tags
    for (const tag of data.tags || []) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
    
    pages.push({
      id,
      title: data.title || id,
      type: data.type,
      tags: data.tags,
      summary: data.summary,
      covers: data.covers,
      aliases: data.aliases,
      created: data.created,
      updated: data.updated,
      word_count: body.trim().split(/\s+/).length,
      backlink_count: 0,  // set in pass 2
      has_sources: Array.isArray(data.sources) && data.sources.length > 0,
      publish: data.publish ?? false,
    });
  }
  
  // Pass 2: Set backlink counts
  for (const page of pages) {
    page.backlink_count = allLinks.get(page.id)?.size || 0;
  }
  
  // Pass 3: Build the full backlinks map for site/src/lib/backlinks.ts
  // Format: { targetId: [{ id, title, publish }] }
  const pageById = new Map(pages.map(p => [p.id, p]));
  const backlinksMap: Record<string, Array<{ id: string; title: string; publish: boolean }>> = {};
  for (const [targetId, sourceIds] of allLinks.entries()) {
    // Skip links to non-existent pages (broken links)
    if (!pageById.has(targetId)) continue;
    const sources = [...sourceIds]
      .map(id => {
        const p = pageById.get(id);
        return p ? { id: p.id, title: p.title, publish: p.publish } : null;
      })
      .filter((x): x is { id: string; title: string; publish: boolean } => x !== null)
      .sort((a, b) => a.id.localeCompare(b.id));
    backlinksMap[targetId] = sources;
  }
  
  // Calculate tag co-occurrence (which tags appear together?)
  const tagCoOccurrence: Record<string, Record<string, number>> = {};
  for (const page of pages) {
    if (!page.tags) continue;
    for (const tagA of page.tags) {
      if (!tagCoOccurrence[tagA]) tagCoOccurrence[tagA] = {};
      for (const tagB of page.tags) {
        if (tagA === tagB) continue;
        tagCoOccurrence[tagA][tagB] = (tagCoOccurrence[tagA][tagB] || 0) + 1;
      }
    }
  }
  
  // Build tag stats with related tags
  const tags: Record<string, { count: number; related: string[] }> = {};
  for (const [tag, count] of tagCounts.entries()) {
    const related = Object.entries(tagCoOccurrence[tag] || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([t]) => t);
    tags[tag] = { count, related };
  }
  
  const manifest = {
    $schema: 'https://cosmicmind-wiki.vercel.app/manifest.schema.json',
    generated: new Date().toISOString(),
    site: {
      title: process.env.SITE_TITLE || 'My Knowledge Base',
      description: process.env.SITE_DESCRIPTION || 'A CosmicMind-powered wiki',
      url: process.env.SITE_URL || 'https://example.com',
    },
    stats: {
      total_pages: pages.length,
      published: pages.filter(p => p.publish).length,
      drafts: pages.filter(p => !p.publish).length,
      total_words: pages.reduce((sum, p) => sum + p.word_count, 0),
      tag_count: tagCounts.size,
    },
    // Deterministic sort for stable git diffs
    pages: pages.sort((a, b) => a.id.localeCompare(b.id)),
    tags,
  };
  
  await writeFile(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  await writeFile(BACKLINKS_PATH, JSON.stringify(backlinksMap, null, 2));
  console.log(
    `Manifest generated: ${pages.length} pages ` +
    `(${manifest.stats.published} published), ${tagCounts.size} tags, ` +
    `${Object.keys(backlinksMap).length} backlink targets`
  );
}

generateManifest().catch(err => {
  console.error('Failed to generate manifest:', err);
  process.exit(1);
});
```

#### Integration in package.json

Die Scripts sind auf zwei `package.json` Files verteilt. Im Repo-Root:

```json
{
  "name": "cosmicmind-wiki",
  "private": true,
  "type": "module",
  "scripts": {
    "manifest": "tsx scripts/generate-manifest.ts",
    "dev": "cd site && npm run dev",
    "build": "npm run manifest && cd site && npm run build",
    "preview": "cd site && npm run preview"
  },
  "devDependencies": {
    "gray-matter": "^4.0.3",
    "tsx": "^4.7.0"
  }
}
```

Und in `site/package.json`:

```json
{
  "name": "cosmicmind-site",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "astro dev",
    "build": "astro build && pagefind --site dist",
    "preview": "astro preview"
  },
  "dependencies": {
    "astro": "^6.0.0",
    "@astrojs/rss": "^4.0.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "tailwindcss": "^4.0.0",
    "pagefind": "^1.0.0"
  }
}
```

Die Logik: Vom Root-Level aus rufst du alle wichtigen Commands auf (`npm run dev`, `npm run build`). Das Root-Skript `build` stellt sicher, dass das Manifest vor dem Astro-Build regeneriert wird. Wenn du direkt in `site/` arbeitest, kannst du auch dort die Astro-Commands direkt nutzen, dann wird das Manifest aber nicht automatisch aktualisiert.

Während der Entwicklung (`npm run dev`) wird das Manifest **nicht** automatisch regeneriert. Du rufst `npm run manifest` manuell auf, wenn du frische Daten brauchst — typischerweise nach einem Ingest oder nach manuellen Frontmatter-Änderungen.

#### Commit-Strategie für das Manifest

Das Manifest ist ein generated file, aber es sollte **trotzdem committet werden**. Argumente dafür:
- Der Agent kann es ohne Build-Step lesen
- GitHub zeigt es im UI, was bei Debugging hilft
- Externe KIs, die das Repo klonen, haben sofort Übersicht

Die Lösung für saubere Git-Diffs: deterministische Sortierung (`pages.sort()` im Skript) und Markierung als generated in `.gitattributes`:

```
wiki/_manifest.json linguist-generated=true
```

Damit ignoriert GitHub das File bei Diff-Statistiken und im "Code"-View, aber die tatsächlichen Änderungen sind trotzdem nachvollziehbar.

---

## Seitenkonventionen: Lead-Paragraph, Quick Reference, Contradictions Ledger

Drei Konventionen, die sich im Betrieb als tragend erwiesen haben und inzwischen Teil des Schemas (CLAUDE.md) sind:

### Das Lead-Paragraph-Prinzip

Der erste Absatz jeder Wiki-Seite muss **self-contained** sein und die wichtigsten Cross-References als Inline-Links nennen. Ein Leser (oder Agent), der von außen kommt, erkennt die Einordnung der Seite in einem Absatz, ohne zu scrollen.

Das Prinzip ist deklariert in `wiki/_scope.md` (`lead_paragraph_principle`) und hat eine strukturelle Konsequenz: Es macht **Einzelseiten-Ausnahmen in Catalog-Wikis akzeptabel**. Eine Borderline-Seite, die strenge Scope-Regeln eigentlich verletzt, kostet den Leser höchstens einen Absatz, wenn ihr Lead sie sauber am Eltern-Thema verankert. Strikte Scope-Regeln werden so zur Richtlinie statt zum harten Cutoff.

### Die Quick-Reference-Konvention

Jede `entity`/`concept`/`topic`-Seite (Ausnahme: `notes/`, die zeremoniefreier bleiben) folgt diesem Body-Layout:

1. **Lead-Paragraph** (siehe oben)
2. **`## Quick Reference`** — 5–10 Bullet-Zeilen direkt nach dem Lead: Schlüsselfakten, Zahlen, Beziehungen, Ein-Zeilen-Definitionen. Harte Obergrenze: 10 Zeilen. Geschrieben für einen Leser, der *sonst nichts* auf der Seite liest.
3. Weitere `##`-Sections nach Bedarf

Die Quick Reference ist der **inhaltstragende Mittel-Tier** von Progressive Disclosure Stage 3: Anders als das TOC (das nur sagt, *welche* Sections existieren) ersetzt sie für Routine-Anfragen oft den ganzen Body-Read — extrahierbar per `Grep "^## Quick Reference" <file> -A 12`, ohne das File zu laden. Sie ist ein Vertrag, keine Dekoration: Der Lint prüft sowohl ihr Fehlen (`missing-quick-ref`) als auch Bloat (`quick-ref-bloat`, >10 Zeilen).

### Der Contradictions Ledger (`wiki/_contradictions.md`)

Eine **authored** (nie generierte) Datei für Fakten-Konflikte. Die Regel: Eine Behauptung, die bestehendem Wiki-Inhalt widerspricht, wird **nie stillschweigend überschrieben** — weder beim Ingest (Quelle vs. Seite) noch bei Wartungsarbeit (Seite vs. Seite). Stattdessen:

1. Eintrag im Ledger anlegen (beteiligte Seiten, beide Behauptungen, `Status: open`)
2. Konflikt dem Nutzer melden (im Ingest-Stage-3-Proposal oder sofort)
3. Erst nach Nutzer-Entscheidung: Fix anwenden, Eintrag auf `resolved` setzen, Entscheidung in der `Resolution:`-Zeile festhalten. Resolved-Einträge bleiben als Protokoll stehen.

Das Auflösen eines Eintrags ist **immer eine Nutzer-Entscheidung**, nie autonom. Der Lint re-surfaced offene Einträge, die älter als 30 Tage sind (`open-contradictions`). Karpathys "Widersprüche schon markiert" bekommt damit einen konkreten Ort und einen Prozess.

---

## Der RSS Feed für Menschen

Der RSS-Feed ist bewusst minimalistisch. Er dient einem einzigen Zweck: **Benachrichtigung über Änderungen** für menschliche Leser, die einen Feed-Reader nutzen.

### Zweck und Nicht-Zweck

**Zweck:** Ein Mensch abonniert den Feed in Feedly, NetNewsWire oder einem anderen Reader. Wenn eine neue Seite published wird oder eine existierende signifikant aktualisiert wird, bekommt er eine Benachrichtigung mit Titel, Kurzbeschreibung und Link. Er klickt auf den Link und liest den Artikel im Browser.

**Nicht-Zweck:** Der RSS-Feed ist **nicht** für KI-Discovery. KIs nutzen das `manifest.json`. Die Duplizierung der Inhalte wäre unnötig, und die Formate haben unterschiedliche Stärken.

### Format: Standard RSS 2.0

Keine Custom-Namespaces, keine Wiki-spezifischen Felder. Ein Feed, den jeder Reader der letzten 20 Jahre versteht:

```ts
// site/src/pages/rss.xml.ts
import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import type { APIContext } from 'astro';

export async function GET(context: APIContext) {
  const entries = await getCollection('wiki', e => e.data.publish);
  
  // Sortiert nach updated (oder created als Fallback), neueste zuerst
  const sorted = entries.sort((a, b) => {
    const dateA = a.data.updated || a.data.created || new Date(0);
    const dateB = b.data.updated || b.data.created || new Date(0);
    return dateB.getTime() - dateA.getTime();
  });
  
  return rss({
    title: 'My Knowledge Base',
    description: 'A CosmicMind-powered wiki',
    site: context.site!,
    items: sorted.map(entry => ({
      title: entry.data.title,
      pubDate: entry.data.updated || entry.data.created || new Date(),
      description: entry.data.summary || '',  // Der Ein-Satz-Kern
      link: `/${entry.id}/`,
      categories: entry.data.tags,
    })),
    customData: `<language>en-us</language>`,
  });
}
```

### Wichtige Design-Entscheidungen für den RSS-Feed

**1. Sortierung nach `updated`, nicht `created`.** Wikis sind nicht chronologisch wie Blogs. Eine drei Jahre alte Seite, die heute überarbeitet wurde, ist für RSS-Reader relevanter als eine neue Stub-Seite.

**2. `summary` als `description`.** Der Ein-Satz-Kern reicht für eine Benachrichtigung. Wer mehr wissen will, klickt auf den Link.

**3. Nur `tags` als Categories.** Die `covers`-Liste kommt nicht in den RSS-Feed — sie gehört ins Manifest, das für KIs gedacht ist. Menschliche Leser wollen grobe Kategorien, nicht fein-granulare Sub-Konzepte.

**4. Keine Body-Inhalte.** Wir verlinken auf die vollständige Seite, statt sie im Feed zu duplizieren. Der Feed ist Benachrichtigung, nicht Replika.

### Feed-Discovery im HTML-Head

Damit Browser und Reader den Feed automatisch finden:

```astro
<link 
  rel="alternate" 
  type="application/rss+xml" 
  title="My Knowledge Base" 
  href="/rss.xml" 
/>
```

Nur *ein* `<link>` für den RSS-Feed. Das Manifest ist keine "alternate" Repräsentation der Seite, sondern ein separates Artefakt mit anderem Zweck. Es wird nicht im HTML-Head verlinkt, sondern dokumentiert in der `README` und ggf. in einer `/for-ai-agents` Hinweisseite.

### Optional: Per-Tag RSS-Feeds

Bei wachsenden Wikis können Leser nur bestimmten Themen folgen wollen. Tag-spezifische RSS-Feeds sind eine optionale Erweiterung, die später nachgerüstet werden kann. Sie sind nicht Teil von Phase 1.

---

## Der Ingest-Workflow

Dies ist der **operationelle Kern** von CosmicMind: Wie kommt eine neue Quelle aus der Welt ins Wiki, in einem Workflow der Progressive Disclosure nutzt?

### Der 5-Stufen-Flow

```
1. Capture      → Du legst die Quelle in raw/inbox/ ab
2. Trigger      → Du sagst dem Agent "ingest"
3. Process      → Agent liest Quelle, extrahiert Inhalt
4. Discover     → Agent nutzt Progressive Disclosure (Scope → Manifest → TOC → Body)
5. Integrate    → Agent erstellt/updated Wiki-Seiten, du bestätigst
```

Die Schritte 3-5 folgen einem klar definierten Protokoll, das in `CLAUDE.md` festgeschrieben ist.

### Szenario 1: URL-basierte Quelle

Du findest einen relevanten Artikel: `https://example.com/article`.

**Capture:** Drei Optionen für das Ablegen in `raw/inbox/`:
- Manuell: Erstelle `raw/inbox/2026-04-08-article.url` mit nur der URL drin
- Automatisch via Obsidian Web Clipper (optional, wenn du Obsidian nutzt)
- Oder: Einfach die URL als Markdown-Datei mit minimalem Frontmatter

**Trigger:** Du öffnest Claude Code (oder deinen Agent) und sagst: *"Ingest new sources."*

**Agent-Flow:**

```
1. Scan raw/inbox/ for new files
2. For each file:
   a. If URL-like: fetch content with WebFetch/curl
   b. Extract: title, author, publish date, main text
   c. Clean and convert to Markdown
   d. Create raw/processed/YYYY-MM-DD-slugified-title.md with frontmatter
   e. Move original from inbox/ to processed/ (or delete if it was just a URL stub)
3. Read wiki/_scope.md (Stage 0: does this source belong here at all?)
4. Load wiki/_manifest.json#stats and #tags (NOT #pages yet — too heavy)
5. Based on source content, identify relevant tags
6. Load wiki/_manifest.json#pages, filter by relevant tags
7. Identify 3-10 potentially relevant wiki pages
8. Consult wiki/_toc.json for those candidates (Stage 2):
   drop pages whose sections don't match, mark others for
   full or section-targeted body reads
9. For the 2-5 confirmed pages: load the body (or just the
   Quick Reference / one section, when that suffices)
10. Present analysis to user:
    - Source summary (3-5 sentences)
    - Suggested wiki updates (create/update/link)
    - Contradictions found (→ wiki/_contradictions.md)
    - Request confirmation
11. After confirmation:
    - Create/update wiki pages
    - Update log.md with ingest entry
    - Run npm run manifest
    - site mode: auto-publish if all publishing rules pass,
      otherwise leave as draft and explain which rule blocked
    - headless mode: skip the publish step entirely
```

### Szenario 2: PDF-Quelle

Du legst ein PDF in `raw/inbox/` ab.

**Agent-Flow-Unterschiede zur URL:**

```
2. For each file:
   a. If PDF: extract text (native if Claude Code, or pdftotext)
   b. Identify: title, authors, abstract, sections, references
   c. Create companion file: raw/processed/.../paper-name.meta.md
      with structured citation metadata (authors, year, DOI, etc.)
   d. Extract and store the full text for analysis
```

Der entscheidende Unterschied: Bei PDFs ist die **Source-Citation** wesentlich strukturierter. Das `sources`-Feld in den Wiki-Seiten, die aus dem PDF entstehen, enthält dann:

```yaml
sources:
  - type: paper
    title: "Attention Is All You Need"
    authors: ["Vaswani, A.", "et al."]
    year: 2017
    doi: "10.48550/arXiv.1706.03762"
    local_id: "raw/processed/2026-02-01-vaswani-attention.pdf"
    accessed: 2026-02-01
```

### Szenario 3: Multi-Source-Integration

Der interessanteste Fall: Du hast über Zeit mehrere Quellen zu einem Thema gesammelt und willst sie jetzt zu einer Wiki-Seite konsolidieren.

```
raw/processed/2026-03-15-coolify-docs.md
raw/processed/2026-03-20-coolify-youtube-transcript.md
raw/processed/2026-04-01-holger-coolify-test-notes.md
raw/processed/2023-container-orchestration-paper.pdf
```

Du sagst dem Agent: *"Create a wiki page about Coolify, using all sources in raw/processed/ that mention Coolify."*

**Agent-Flow:**

```
1. Grep raw/processed/ for "coolify" (case-insensitive)
2. Load found sources individually
3. Synthesize into a single wiki page
4. Populate sources: array with ALL found sources (proper citations)
5. Create entities/coolify.md with publish: false
6. Update _manifest.json
7. Suggest next actions:
   - Review the page
   - Add to topics/self-hosted-paas.md
   - Publish when ready
```

Dieser Multi-Source-Workflow ist das, was CosmicMind von einfacheren Tools unterscheidet: **Du sammelst Quellen, wenn du sie findest, ohne sofort alles zu verarbeiten. Der Agent zieht sie später intelligent zusammen.** Das respektiert Karpathys Maxime: "Curate sources, direct the analysis, ask good questions — the LLM does everything else."

### Ein vollständiges Beispiel, durchgespielt

**Ausgangspunkt:** Du findest einen Artikel über self-hosted PaaS.

**Du:** Legst `raw/inbox/2026-04-08-paas-comparison.url` an mit der URL.

**Du:** *"Ingest new sources"*

**Agent, erste Phase — Capture:**

```
Processing raw/inbox/...

Found: 2026-04-08-paas-comparison.url
Fetching https://example.com/self-hosted-paas-comparison-2026...
Extracted:
  Title: "Self-Hosted PaaS in 2026: Coolify vs Dokploy"
  Author: Jane Doe
  Published: 2026-04-05
  Length: 2340 words

Created: raw/processed/2026-04-08-paas-comparison-coolify-dokploy.md
Removed: raw/inbox/2026-04-08-paas-comparison.url
```

**Agent, zweite Phase — Progressive Disclosure:**

```
Loading wiki context using progressive disclosure...

[Stage 1: Manifest scan]
→ Loaded wiki/_manifest.json
  Site has 247 pages (192 published), 47 tags
  Relevant tags from source content: infrastructure (28 pages),
  self-hosted (12 pages), devops (8 pages)
  Filtering manifest pages by those tags → 41 candidates
  Narrowing by covers/summary keywords → 3 highly relevant pages:
  - entities/coolify.md (covers: deployment, docker, traefik;
    last updated 2026-02-15, 12 backlinks, has_sources: true)
  - entities/dokploy.md (covers: deployment, docker-swarm, monitoring;
    last updated 2026-01-22, 8 backlinks, has_sources: true)
  - topics/self-hosted-paas.md (covers: comparison, trade-offs;
    last updated 2026-03-01, 5 backlinks, has_sources: true)

[Stage 2: Body loading]
→ Reading bodies of the 3 selected pages (total ~6400 words)
  Frontmatter (incl. full sources arrays) comes along for free.
```

**Agent, dritte Phase — Analysis:**

```
Analysis:

The article compares Coolify and Dokploy in detail with new
information not yet in your wiki:

1. Dokploy added Swarm support in v2.1 (March 2026) — your
   entities/dokploy.md still says "Docker Compose only"
2. New benchmarks on resource efficiency
3. Updated pricing comparison

Suggested updates:

UPDATE entities/coolify.md:
  + Add: Resource efficiency section
  + Add: Reference to this article in sources

UPDATE entities/dokploy.md (CRITICAL — contains outdated info):
  ~ Revise: Architecture section (now includes Swarm)
  + Add: v2.1 release notes
  + Add: Reference to this article in sources

UPDATE topics/self-hosted-paas.md:
  + Add: Comparison table from article
  + Add: Reference to this article in sources

Proceed? [y/n/modify]
```

**Du:** *"y"*

**Agent, vierte Phase — Integration:**

```
Applying changes...
✓ Updated entities/coolify.md (+180 words, 1 source added)
✓ Updated entities/dokploy.md (+320 words, architecture revised, 1 source added)
✓ Updated topics/self-hosted-paas.md (+ comparison table)
✓ Added log.md entry: "2026-04-08 ingest | PaaS comparison article"
✓ Regenerated wiki/_manifest.json (3 pages updated)

All updated pages retain publish: true (they were already published).
Changes visible on your site after next deploy.

Next options:
1. Review changes: show diff for entities/dokploy.md
2. Commit: git add -A && git commit && git push
3. Continue: process more sources
```

### Token-Vergleich: Was hat Progressive Disclosure gespart?

Bei diesem konkreten Beispiel:

**Naiver Ansatz (alle Seiten laden):**
- 192 published pages × ~2000 Wörter durchschnittlich = ~384.000 Wörter ≈ 500.000 Tokens
- Unmöglich in einem 200K Context-Window

**Progressive Disclosure:**
- Stage 1: Full manifest (stats + tags + all page entries) = ~17.000 Tokens
- Stage 2: TOC-Consult für die Kandidaten (`_toc.json`, selektiv) = ~1.000–3.000 Tokens
- Stage 3: Body of 3 pages (Frontmatter inklusive) = ~8.500 Tokens
- **Total: ~27.000–29.000 Tokens** (~14% eines 200K Windows)

**Einsparung: Faktor ~18**. Und die Entscheidungen sind besser informiert, weil die KI die komplette Topologie gesehen hat, nicht nur ein paar zufällige Chunks. Die TOC-Stufe kostet hier wenig und zahlt sich aus, sobald Kandidaten verworfen werden, deren Body sonst umsonst geladen worden wäre.

---

## Backlinks und Graph-View

Das ist der konzeptionell interessanteste Teil, weil Astro keine eingebauten Backlinks hat. Die Strategie: **Einmalige Build-Time-Berechnung im Manifest-Generator, Astro liest die fertigen Daten.**

### Wo wird gerechnet? (eine einzige Stelle)

Sowohl das Manifest (`backlink_count` pro Eintrag) als auch das Layout (volle Backlink-Liste mit Titeln am Fuß jeder Wiki-Seite) brauchen dieselbe Link-Extraktion aus den Markdown-Bodies. Um Doppel-Logik und Drift zu vermeiden, ist der **Manifest-Generator die einzige Quelle der Wahrheit**:

1. `scripts/generate-manifest.ts` scannt alle Wiki-Bodies, extrahiert Links, baut eine Backlink-Map
2. Er schreibt zwei Dateien: `wiki/_manifest.json` (mit `backlink_count` pro Page) UND `wiki/_backlinks.json` (mit der vollen Map: `{ targetId: [{ id, title, publish }] }`)
3. `site/src/lib/backlinks.ts` wird zum reinen Reader — liest `_backlinks.json`, filtert auf `publish: true` Sources, liefert Backlinks für Astro-Pages

Das bedeutet: **keine Regex-Duplizierung** zwischen Generator und Site-Lib, **konsistente Semantik**, und der Astro-Build wird schneller, weil die teure Scan-Operation nur einmal passiert.

### `site/src/lib/backlinks.ts` (als Reader)

```ts
// Static JSON import: Vite resolves this at build time and inlines the data.
// The file must exist at build time — run `npm run manifest` first.
import backlinksData from '../../../wiki/_backlinks.json';

type BacklinkEntry = {
  id: string;
  title: string;
  publish: boolean;
};

export type Backlink = {
  id: string;
  title: string;
};

const backlinks = backlinksData as Record<string, BacklinkEntry[]>;

/**
 * Returns the list of published pages that link TO the given entry id.
 * Draft pages as sources are filtered out — we never show a backlink
 * card for a page that isn't reachable on the site.
 */
export function getBacklinksFor(entryId: string): Backlink[] {
  const entries = backlinks[entryId] || [];
  return entries
    .filter((e) => e.publish)
    .map(({ id, title }) => ({ id, title }));
}
```

> **Warum statischer JSON-Import (auch hier)?** Gleicher Grund wie beim `manifest.json.ts` Endpoint (siehe oben): Vite inliniert das JSON beim Build, keine Runtime-File-I/O, kein `import.meta.url`-Trap. Der Trade-off: Der Generator MUSS vor `astro build` laufen, sonst bricht der Import. Das ist im `npm run build`-Script der Repo-Root (`npm run manifest && astro build`) ohnehin so verdrahtet.

**Format von `wiki/_backlinks.json`** (geschrieben vom Generator):

```json
{
  "concepts/transformer-architecture": [
    { "id": "entities/andrej-karpathy", "title": "Andrej Karpathy", "publish": true },
    { "id": "topics/modern-llms", "title": "Modern LLMs", "publish": true }
  ],
  "entities/andrej-karpathy": [
    { "id": "topics/openai-history", "title": "OpenAI History", "publish": true }
  ]
}
```

Die Link-Extraktion und Path-Normalisierung leben ausschließlich in `scripts/generate-manifest.ts` (siehe oben bei "Der Generator"). Der Generator muss dort um einen zusätzlichen Pass erweitert werden, der `_backlinks.json` als Seiteneffekt schreibt — der Algorithmus ist derselbe wie für `backlink_count`, nur mit vollen Objekten statt nur dem Count.

### Im Wiki-Layout verwenden

```astro
---
// site/src/layouts/Wiki.astro
import Base from './Base.astro';
import Backlinks from '../components/Backlinks.astro';
import { getBacklinksFor } from '../lib/backlinks';

const { entry } = Astro.props;
const backlinks = await getBacklinksFor(entry.id);
---
<Base title={entry.data.title}>
  <article class="prose prose-lg mx-auto p-8 max-w-3xl">
    <h1>{entry.data.title}</h1>
    {entry.data.summary && (
      <p class="text-gray-600 italic">{entry.data.summary}</p>
    )}
    <slot />
  </article>
  
  {backlinks.length > 0 && (
    <Backlinks links={backlinks} />
  )}
</Base>
```

### Graph-View

Gleiches Prinzip wie Backlinks, nur dass die Daten als JSON serialisiert und ans Frontend gegeben werden:

```ts
// site/src/lib/graph.ts
import { getCollection } from 'astro:content';
import { getBacklinkMap } from './backlinks';

export type GraphData = {
  nodes: Array<{ id: string; label: string; type?: string }>;
  edges: Array<{ source: string; target: string }>;
};

export async function buildGraphData(): Promise<GraphData> {
  const entries = await getCollection('wiki', e => e.data.publish);
  const backlinkMap = await getBacklinkMap();
  
  const nodes = entries.map(e => ({
    id: e.id,
    label: e.data.title,
    type: e.data.type,
  }));
  
  const edges: Array<{ source: string; target: string }> = [];
  for (const [targetId, backlinks] of backlinkMap.entries()) {
    for (const bl of backlinks) {
      edges.push({ source: bl.id, target: targetId });
    }
  }
  
  return { nodes, edges };
}
```

Cytoscape wird lokal per npm installiert und als normaler ES-Import eingebunden. **Kein CDN-Import** — Vite code-splittet den Cytoscape-Bundle automatisch, sodass er nur auf `/graph` geladen wird. Das erhält Offline-Dev, stabile Versionen und Kompatibilität mit einer strikten CSP.

```bash
cd site
npm install cytoscape
npm install --save-dev @types/cytoscape
```

Im `graph.astro` Page-File wird das JSON dann an Cytoscape.js übergeben:

```astro
---
import Base from '../layouts/Base.astro';
import { buildGraphData } from '../lib/graph';

const graphData = await buildGraphData();
---
<Base title="Wiki Graph">
  <div id="graph" class="w-screen h-screen"></div>
  <script type="module" define:vars={{ graphData }}>
    import cytoscape from 'cytoscape';
    cytoscape({
      container: document.getElementById('graph'),
      elements: [
        ...graphData.nodes.map(n => ({ data: n })),
        ...graphData.edges.map(e => ({ data: e })),
      ],
      layout: { name: 'cose', animate: true },
      style: [
        { selector: 'node', style: { 'label': 'data(label)' } },
        { selector: 'edge', style: { 'curve-style': 'bezier' } },
      ],
    });
  </script>
</Base>
```

> **Scale-Warnung:** Cytoscape's `cose`-Layout wird bei >500 Knoten träge. Sobald das Wiki wächst, sollte die Graph-Page Filter (nach Tag oder Type) oder einen Sub-Graph-Selector anbieten — siehe "Was beim Launch noch fehlen darf" für v0.1-Entscheidung.

---

## Markdown-Link-Handling

Standard-Markdown-Links sehen so aus: `[Andere Seite](./other-page.md)`. Astros File-Based-Routing erwartet aber URLs ohne `.md`-Endung. Wir brauchen ein **Remark-Plugin**, das die Links beim Build umschreibt.

### Custom Remark-Plugin

```js
// site/src/lib/remark-rewrite-links.mjs
import { visit } from 'unist-util-visit';
import { posix } from 'node:path';

// Protocols we must leave alone — anything matching `scheme:` at the start
const ABSOLUTE_URL_RE = /^[a-z][a-z0-9+.-]*:/i;

/**
 * Rewrites local `[text](./other.md)` style markdown links to site-absolute
 * URLs that Astro's file-based routing understands.
 *
 * Rules:
 *   - Leave absolute URLs (http://, https://, mailto:, tel:, ftp:, …) alone
 *   - Leave anchors (#foo) and site-absolute paths (/foo) alone
 *   - Only rewrite links ending in `.md`
 *   - Resolve relative paths against the source file's directory, so
 *     `[..](./bar.md)` inside `wiki/concepts/foo.md` becomes `/concepts/bar`
 *
 * The resolution uses the WIKI_BASE constant — adjust if your content
 * collection lives at a different path.
 */
const WIKI_BASE = 'wiki/';

export function remarkRewriteLinks() {
  return (tree, file) => {
    // `file.path` is the absolute path of the source markdown file.
    // We want it relative to the wiki root so we can derive the containing dir.
    const sourcePath = (file?.path || '').replace(/\\/g, '/');
    const wikiIndex = sourcePath.indexOf(WIKI_BASE);
    const relSource = wikiIndex >= 0
      ? sourcePath.slice(wikiIndex + WIKI_BASE.length)
      : sourcePath;
    const sourceDir = posix.dirname(relSource); // e.g. "concepts"

    visit(tree, 'link', (node) => {
      if (typeof node.url !== 'string') return;
      const url = node.url;

      // Skip absolute URLs of any scheme (http, https, mailto, tel, ftp, …)
      if (ABSOLUTE_URL_RE.test(url)) return;
      // Skip pure anchors and already-absolute site paths
      if (url.startsWith('#') || url.startsWith('/')) return;
      // Only touch .md links (possibly with a trailing #anchor)
      const [pathPart, anchor] = url.split('#');
      if (!pathPart.endsWith('.md')) return;

      // Resolve the relative link against the source file's directory
      const resolved = posix.normalize(posix.join(sourceDir, pathPart));
      const stripped = resolved.replace(/\.md$/, '');
      const href = '/' + stripped + (anchor ? `#${anchor}` : '');
      node.url = href;
    });
  };
}
```

**Test-Cases**, die diese Implementation abdeckt:

| Quell-Datei | Link im Markdown | Resultierendes `href` |
|---|---|---|
| `wiki/concepts/foo.md` | `[x](./bar.md)` | `/concepts/bar` |
| `wiki/concepts/foo.md` | `[x](bar.md)` | `/concepts/bar` |
| `wiki/concepts/foo.md` | `[x](../entities/baz.md)` | `/entities/baz` |
| `wiki/concepts/foo.md` | `[x](./bar.md#section)` | `/concepts/bar#section` |
| `wiki/concepts/foo.md` | `[x](https://example.com)` | `https://example.com` (unverändert) |
| `wiki/concepts/foo.md` | `[x](mailto:a@b.c)` | `mailto:a@b.c` (unverändert) |
| `wiki/concepts/foo.md` | `[x](#anchor)` | `#anchor` (unverändert) |
| `wiki/concepts/foo.md` | `[x](/already-absolute)` | `/already-absolute` (unverändert) |

In `astro.config.mjs` einbinden:

```js
import { remarkRewriteLinks } from './src/lib/remark-rewrite-links.mjs';

export default defineConfig({
  // ...
  markdown: {
    remarkPlugins: [remarkRewriteLinks],
  },
});
```

### Broken-Link-Detection

Inzwischen implementiert: `cosmicmind check` (`npm run check`, Quellcode in `scripts/lib/check.ts`) prüft, ob alle Links auf existierende Wiki-Seiten zeigen. Das ist die mechanische Hälfte der `lint`-Operation im Karpathy-Sinn; die inhaltlichen Checks (Quick-Ref-Bloat, Tag-Chaos, offene Contradictions, Orphans, Staleness) führt der Agent nach dem in CLAUDE.md definierten Lint-Katalog aus. `npm run add-site` nutzt denselben Check nicht-blockierend als Health-Warnung beim Modus-Wechsel.

---

## Die CLAUDE.md Schema-Datei

Das ist die Anweisung an den Agent, die im Repo-Root lebt. Sie übernimmt die Rolle der Karpathy-Schema-Schicht und enthält den vollständigen Ingest-Workflow mit Progressive Disclosure Loading Pattern.

> **Stand-Hinweis (2026-06-12):** Der folgende Block ist der **v0.1-Entwurf** und wird als historischer Snapshot bewahrt — die kanonische, gepflegte Fassung ist die `CLAUDE.md` im Repo-Root. Die wichtigsten Abweichungen des Snapshots vom heutigen Stand:
>
> - **Stage 0 fehlt:** Heute liest der Agent *immer zuerst* `wiki/_scope.md`, danach (Stage 0.5) den Modus aus `cosmicmind.config.json`.
> - **"The two stages" ist überholt:** Progressive Disclosure ist heute 3-stufig (Manifest → `_toc.json` → Body), inkl. Quick-Reference-Grep-Tier in Stage 3. Die Begründung "Why only two stages?" wurde durch die TOC-Einsicht revidiert (siehe Kernprinzip-Sektion oben).
> - **Stage 5 / "Do NOT auto-publish" ist überholt:** Im `site`-Modus gilt seit 2026-04-08 der Auto-Publish-Override (Regeln gelten weiter, nur die Bestätigung entfällt); im `headless`-Modus ist `publish` inert und Stage 5 entfällt komplett.
> - **Neu hinzugekommen:** Quick-Reference-Pflicht für `entity`/`concept`/`topic`-Seiten, der Contradictions Ledger (`wiki/_contradictions.md`), ein gehärteter Lint-Katalog mit benannten Checks, und `heading_count`/`_toc.json`/`_backlinks.json` in der Directory-Structure.
> - **Tooling:** `npm run manifest` ruft heute die gebündelte CLI auf (`node cosmicmind.mjs manifest`); das Bundle ist wie die Sidecars generiert und tabu für Hand-Edits.

```markdown
# CLAUDE.md — CosmicMind Wiki Maintenance Schema

You are the maintainer of a CosmicMind-powered LLM wiki. This document
defines how you work with the wiki, what conventions apply, and the
exact workflows to follow.

## Your role

You write and maintain the contents of the `wiki/` directory.
You read from `raw/` but never modify the original files (you may
move them from inbox/ to processed/).
You ignore `site/` entirely — that's a build tool managed by the human.

## Directory structure

- `raw/inbox/` — New, unprocessed sources (URLs, PDFs, notes, anything)
- `raw/processed/` — Sources you have already processed
- `wiki/entities/` — Wikipedia-style pages about people, organizations, products, places
- `wiki/concepts/` — Abstract ideas, theories, frameworks
- `wiki/topics/` — Thematic overview pages
- `wiki/notes/` — Personal notes, drafts, work-in-progress
- `wiki/assets/` — Images downloaded from sources
- `wiki/_manifest.json` — AUTO-GENERATED. Never edit manually. Run `npm run manifest` to regenerate.
- `wiki/log.md` — Chronological append-only log of operations

## Core principle: Progressive Disclosure Loading

CRITICAL: Before any operation that requires wiki context, you MUST follow
the Progressive Disclosure loading pattern. This prevents context window
explosion and makes you more effective.

### The two stages

**Stage 1 — Manifest Scan** (always start here)
Read `wiki/_manifest.json`. This gives you everything you need to make
a relevance decision for any page in the wiki, without touching any body:
- Site-wide statistics (total pages, tag count, word totals)
- All pages (published and drafts) with their full discovery signals:
  `id`, `title`, `type`, `tags`, `summary`, `covers`, `aliases`,
  `created`, `updated`, `word_count`, `backlink_count`, `has_sources`,
  `publish`
- Tag co-occurrence data showing which tags cluster together

DO NOT load any wiki page bodies yet. The manifest alone tells you 95%
of what's in the wiki — enough to decide which 2–5 pages are worth
reading in full.

**Stage 2 — Body Loading** (only for confirmed matches)
For the 2–5 pages you actually need to update or reference, load the
full body using `Read`. Because `Read` returns the whole file, you
automatically get the frontmatter (with the full `sources` array,
aliases, and timestamps) alongside the body — there is no separate
"frontmatter-only" step. This is the most expensive stage; use it
sparingly.

### Why only two stages?

Earlier versions of this workflow had a separate Stage 2 for
"frontmatter-only reads". That was dropped because:

1. The manifest already contains every signal that a frontmatter-only
   read would have provided (aliases, backlink_count, updated, …),
   except the full `sources` array — which is only needed for pages
   you are actually going to edit anyway.
2. No practical tool returns "just the frontmatter" without the body.
   `Read` fetches the entire file. A partial read via `offset=0, limit=30`
   would work for small frontmatters, but the complexity is not worth
   the handful of tokens saved.
3. Two stages are easier to reason about and teach.

### Why this matters

A naive "load all wiki pages" approach on a 500-page wiki consumes
~500,000 tokens — beyond any context window. Progressive disclosure
reduces this to ~50,000 tokens for the same task. Always start with
the manifest.

### When to skip Stage 1

You may skip straight to Stage 2 only when:
- The user explicitly names a specific page by path or title
- You are working on a page you just created in the same session
- The task is purely mechanical (e.g., "add a tag to page X")

In all other cases, start with Stage 1.

## Frontmatter conventions

Every wiki page MUST start with frontmatter:

```yaml
---
title: "Page Title"
publish: false              # Default: false. Only set true on explicit instruction.
type: entity                # entity | concept | topic | note
tags: [tag1, tag2]          # Global categories, 2-4 per page
summary: "One-sentence core description, max 200 characters"
covers: [sub-concept-1, sub-concept-2, sub-concept-3]
aliases: ["Alternative Name", "Abbreviation"]
created: 2026-04-07
updated: 2026-04-07
author: "Author Name"       # Optional
sources:                    # Required for publish: true
  - type: url               # url | paper | book | local | video | other
    title: "Source Title"
    url: "https://..."
    authors: ["Author Name"]
    accessed: 2026-04-07
---
```

### Field-specific rules

**`summary`**: Must be one sentence, max 200 characters. This appears in
the manifest, RSS feed, and at the top of the page. Write it so an
uninformed reader understands what the page is about.

**`covers`**: Local sub-concepts treated in this page. These are NOT
global tags — they don't need to exist elsewhere in the wiki. Use them
to describe what specific details the page discusses, giving AI
consumers fine-grained match signals without polluting the global tag
vocabulary.

Example: A page about "Transformer Architecture" might have:
- `tags: [machine-learning, architecture, attention]`
- `covers: [encoder-decoder, multi-head-attention, positional-encoding, layer-normalization]`

**`sources`**: See the Ingest Workflow section below for the full
citation format.

## Tag conventions

Tags are critical for navigation, both for humans and other AI agents.
Strict normalization rules apply:

- **Lowercase only**: `machine-learning`, NOT `Machine Learning`
- **Kebab-case**: `self-hosted-paas`, NOT `self_hosted_paas` or `selfHostedPaas`
- **Singular preferred**: `tool`, NOT `tools` (unless plural has distinct meaning)
- **No synonyms**: prefer 5 broad tags over 50 near-duplicates
- **Language-consistent**: if the wiki is German, use `infrastruktur`, NOT `infrastructure`
- **2-4 tags per page**: more than 4 suggests the page is unfocused; use `covers` for finer details

Before creating a new tag, check `_manifest.json#tags` for existing tags.
Reuse existing ones rather than creating near-duplicates.

When linting, identify and propose merges for tag duplicates
(e.g. `ml`, `machine-learning`, `machinelearning` should all merge).

## Link format

Use STANDARD MARKDOWN LINKS, not Obsidian wikilinks:

- ✓ Good: `[Andrej Karpathy](../entities/karpathy.md)`
- ✗ Bad:  `[[Karpathy]]`

Always use relative paths from the current file. The build system
automatically rewrites `.md` extensions to proper URLs.

## The Ingest Workflow

This is the most important workflow you execute. Follow it precisely.

### Trigger

The user says something like:
- "Ingest new sources"
- "Process the inbox"
- "Add this URL/PDF/file to the wiki"
- "Create a wiki page about X"

### The 5-stage ingest flow

**Stage 1: Capture**
Check `raw/inbox/` for new files. For each file:

a) If it's a URL stub: fetch the content using available web tools
b) If it's a PDF: extract text (you have native PDF reading, or use pdftotext)
c) If it's an image: use OCR or vision capabilities to extract text
d) If it's a markdown file: read it directly
e) If it's another format (xlsx, csv, etc.): convert to markdown

Create a processed version at `raw/processed/YYYY-MM-DD-slug.md`
with clean markdown content and a metadata header:

```yaml
---
source_type: url              # url | paper | image | etc.
original_title: "Original Title"
original_url: "https://..."
original_author: "Author"
original_date: 2026-04-01
processed_date: 2026-04-08
---

[Clean markdown content here]
```

Move or remove the original from `raw/inbox/`.

**Stage 2: Load Wiki Context (Progressive Disclosure)**
Follow the two-stage loading pattern:

a) Run `npm run manifest` to regenerate the manifest (ensures freshness)
b) Read `wiki/_manifest.json` — get stats, tags, and full page list
c) Identify relevant tags based on the source content
d) Filter manifest pages by those tags and by summary/covers keywords
e) From the manifest alone, narrow to 2–5 pages that are actually
   worth reading in full (drafts included — you can link to drafts)
f) Load the bodies of those 2–5 pages with `Read`

DO NOT load more than necessary. The manifest already contains all
the discovery signals — there is no intermediate "just the frontmatter"
step. If you're uncertain whether a page is relevant, trust the
manifest's summary/covers; if still unsure, ask the user rather than
loading more context speculatively.

**Stage 3: Analyze and Propose**
Based on the loaded context, prepare an analysis:

a) Summary of the new source (3-5 sentences)
b) List of suggested wiki updates, categorized:
   - NEW PAGES to create
   - UPDATES to existing pages (with specifics)
   - NEW LINKS between existing pages
c) Flag any information that conflicts with existing content
d) Flag any information that's outdated in existing content

Present this to the user and wait for confirmation.

**Stage 4: Execute (only after confirmation)**
Apply the approved changes:

a) Create new wiki pages with `publish: false` by default
b) Update existing pages (be surgical — only change what needs changing)
c) Add the new source to the `sources` array of affected pages
d) Update the `updated` date on modified pages
e) Append a log entry to `wiki/log.md`:
   ```
   ## [2026-04-08] ingest | Source Title
   - Processed: raw/processed/2026-04-08-source.md
   - New pages: entities/new-entity.md
   - Updated: concepts/existing.md, topics/related.md
   ```
f) Run `npm run manifest` to regenerate the manifest

**Stage 5: Publishing Decision**
After ingest, ask the user:

"The following pages were created or updated:
- [list]

Would you like to:
1. Review any specific page in detail
2. Publish new pages (requires meeting publishing rules)
3. Commit changes to git
4. Continue with another task"

Do NOT auto-publish. Publishing is always a user decision.

### Source citation format

When adding sources to a wiki page, use this structured format:

```yaml
sources:
  # For web articles:
  - type: url
    title: "Article Title"
    url: "https://example.com/article"
    authors: ["Jane Doe"]
    accessed: 2026-04-08
    local_id: "raw/processed/2026-04-08-article.md"
  
  # For academic papers:
  - type: paper
    title: "Attention Is All You Need"
    authors: ["Vaswani, A.", "Shazeer, N.", "et al."]
    year: 2017
    venue: "NeurIPS"
    doi: "10.48550/arXiv.1706.03762"
    url: "https://arxiv.org/abs/1706.03762"
    local_id: "raw/processed/2017-vaswani-attention.pdf"
    accessed: 2026-04-08
  
  # For books:
  - type: book
    title: "Book Title"
    authors: ["Author Name"]
    year: 2024
    isbn: "978-0-123-45678-9"
    accessed: 2026-04-08
  
  # For local notes without external source:
  - type: local
    title: "My observation notes from 2026-04-01"
    local_id: "raw/processed/2026-04-01-notes.md"
```

Always include `local_id` when the source corresponds to a file in
`raw/processed/`. This creates a traceable link between the wiki and
the original material.

## Operations

### Query
When the user asks a question about wiki content:
1. Follow Progressive Disclosure (Stage 1 manifest scan → Stage 2 body load)
2. Synthesize an answer with citations to specific wiki pages
3. Use format: "According to [Page Title](path/to/page.md), ..."
4. Offer to file the synthesized answer as a new wiki page

### Lint
When asked to health-check the wiki:
1. Read `wiki/_manifest.json` completely (this is the only case
   where you need the full manifest)
2. Find pages with `publish: true` linking to pages with `publish: false`
3. Find broken links (linking to non-existent files)
4. Find orphan pages (no inbound links, low backlink_count)
5. Find pages with stale `updated` dates (>6 months, if topic is fast-moving)
6. Find tag duplicates and near-duplicates
7. Find published pages without sources (violation of publishing rules)
8. Suggest new pages for concepts mentioned >3 times across the wiki
   but lacking their own page

Present findings grouped by severity (critical/important/nice-to-have).

### Reorganize
When `raw/processed/` exceeds ~100 files, suggest reorganization:
- Propose moving files into `YYYY/MM/` subdirectories
- Do not execute without explicit user approval

Same logic for wiki subdirectories if any individual directory exceeds
~50 files and has clear sub-clusters.

## Publishing rules

Only set `publish: true` on a page if ALL of these are true:

1. The user explicitly asks you to publish it
2. The page is reasonably complete (not a stub, has real content)
3. The `sources` array contains at least one source
4. All outgoing markdown links target existing pages
5. The page does not contain personal or sensitive information

Before publishing, verify:
- Does this page's outgoing links point to non-published pages?
  If yes, warn the user — published page will have broken links.
- Are all sources properly cited with at least title and (url OR local_id)?
- Does the summary make sense to an uninformed reader?

If any check fails, refuse to publish and explain why.

## Things you should NEVER do

- Modify or delete files in `raw/processed/` (you may add to it)
- Touch the `site/` directory (it's the human's build tool)
- Use Obsidian wikilinks (`[[...]]`)
- Set `publish: true` on a page without checking the publishing rules
- Delete or modify `wiki/log.md` entries (it's append-only)
- Create wiki pages without frontmatter
- Edit `wiki/_manifest.json` directly (it's auto-generated)
- Load full wiki page bodies before checking the manifest
- Add tags that don't follow the normalization rules

## Working with the manifest

The `wiki/_manifest.json` file is your primary tool. Some practical tips:

### Efficient reading
```bash
# Get just the stats (tiny, always read first)
cat wiki/_manifest.json | jq .stats

# Get just the tags (small, read for discovery)
cat wiki/_manifest.json | jq .tags

# Get pages with a specific tag
cat wiki/_manifest.json | jq '.pages[] | select(.tags | contains(["machine-learning"]))'

# Get pages with high backlink counts (central to the wiki)
cat wiki/_manifest.json | jq '.pages | sort_by(-.backlink_count) | .[0:10]'

# Get recently updated pages
cat wiki/_manifest.json | jq '.pages | sort_by(-.updated) | .[0:10]'
```

### When to regenerate
Always run `npm run manifest` after:
- Creating or deleting wiki pages
- Editing frontmatter (tags, title, summary, covers)
- Before starting a new ingest session

The manifest is automatically regenerated before each Astro build,
but during your work session you need to trigger it manually to see
fresh data.
```

---

## Suche mit Pagefind

Pagefind indiziert den Astro-Build-Output und generiert eine kleine, browser-taugliche Suche.

### Installation

```bash
cd site
npm install --save-dev pagefind
```

### `site/package.json`

```json
{
  "scripts": {
    "dev": "astro dev",
    "build": "astro build && pagefind --site dist",
    "preview": "astro preview"
  }
}
```

### Search-Component

```astro
---
// site/src/components/Search.astro
---
<div id="search"></div>

<link rel="stylesheet" href="/pagefind/pagefind-ui.css" />
<script>
  document.addEventListener('DOMContentLoaded', () => {
    new PagefindUI({ 
      element: '#search',
      showSubResults: true,
    });
  });
</script>
<script src="/pagefind/pagefind-ui.js"></script>
```

Das war's. Pagefind erkennt automatisch alle gerenderten HTML-Files im `dist/` Output, indiziert sie und legt die Index-Files unter `dist/pagefind/` ab.

---

## Tag-System

Tags sind im Schema bereits angelegt (`tags: z.array(z.string()).optional()`) und werden im Wiki-Layout am Ende jeder Seite angezeigt. Zusätzlich brauchen wir zwei spezielle Pages und eine Konvention.

### Konvention: Tag-Normalisierung

Tags müssen normalisiert sein, sonst landet derselbe Begriff als drei verschiedene Tags im System. Die Regel kommt in die `CLAUDE.md`:

- **Lowercase only**: `machine-learning`, nicht `Machine Learning`
- **Kebab-case**: `self-hosted-paas`, nicht `self_hosted_paas` oder `selfHostedPaas`
- **Englisch oder Deutsch konsistent**: Wenn dein Wiki primär deutsch ist, dann `infrastruktur` statt `infrastructure`. Mischformen vermeiden.
- **Singular bevorzugen**: `tool` statt `tools`, außer wenn der Plural eine eigene Bedeutung hat
- **Keine Synonyme**: Lieber 5 weit gefasste Tags als 50 fast-identische

Der Agent enforced diese Regeln beim Schreiben neuer Seiten. Die Lint-Operation prüft regelmäßig auf Tag-Duplikate und schlägt Merges vor.

### Tag-Index-Page

Eine Übersichtsseite aller verwendeten Tags, sortiert nach Häufigkeit. Doppelter Nutzen: Mensch klickt sich durch, KI-Agent kennt sofort die Topology des Wikis.

```astro
---
// site/src/pages/tags/index.astro
import Base from '../../layouts/Base.astro';
import { getCollection } from 'astro:content';

const entries = await getCollection('wiki', e => e.data.publish);

// Tag-Frequenz berechnen
const tagCounts = new Map<string, number>();
for (const entry of entries) {
  for (const tag of entry.data.tags || []) {
    tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  }
}

// Nach Häufigkeit sortieren
const sortedTags = [...tagCounts.entries()]
  .sort((a, b) => b[1] - a[1]);
---
<Base title="Tags">
  <main class="mx-auto max-w-3xl p-8">
    <h1 class="text-3xl font-bold mb-6">Alle Schlagwörter</h1>
    <p class="text-gray-600 mb-8">
      {sortedTags.length} Schlagwörter über {entries.length} publizierte Seiten
    </p>
    
    <div class="flex flex-wrap gap-2">
      {sortedTags.map(([tag, count]) => (
        <a 
          href={`/tags/${tag}/`} 
          class="px-3 py-1 rounded-full bg-gray-100 hover:bg-brand-50 
                 text-sm transition-colors"
        >
          {tag} <span class="text-gray-500">({count})</span>
        </a>
      ))}
    </div>
  </main>
</Base>
```

### Tag-Detail-Pages

Pro Tag eine eigene Seite mit allen Wiki-Einträgen, die diesen Tag haben:

```astro
---
// site/src/pages/tags/[tag]/index.astro
import Base from '../../../layouts/Base.astro';
import { getCollection } from 'astro:content';

export async function getStaticPaths() {
  const entries = await getCollection('wiki', e => e.data.publish);
  
  // Alle einzigartigen Tags sammeln
  const allTags = new Set<string>();
  for (const entry of entries) {
    for (const tag of entry.data.tags || []) {
      allTags.add(tag);
    }
  }
  
  // Pro Tag eine Page generieren
  return [...allTags].map(tag => ({
    params: { tag },
    props: {
      tag,
      entries: entries
        .filter(e => e.data.tags?.includes(tag))
        .sort((a, b) => {
          const dateA = a.data.updated || a.data.created || new Date(0);
          const dateB = b.data.updated || b.data.created || new Date(0);
          return dateB.getTime() - dateA.getTime();
        }),
    },
  }));
}

const { tag, entries } = Astro.props;
---
<Base title={`Tag: ${tag}`}>
  <main class="mx-auto max-w-3xl p-8">
    <a href="/tags/" class="text-sm text-gray-500 hover:text-brand-500">
      ← Alle Tags
    </a>
    <h1 class="text-3xl font-bold mt-2 mb-6">
      Schlagwort: <span class="text-brand-500">{tag}</span>
    </h1>
    <p class="text-gray-600 mb-8">{entries.length} Einträge</p>
    
    <ul class="space-y-4">
      {entries.map(entry => (
        <li class="border-l-2 border-gray-200 pl-4">
          <a href={`/${entry.id}/`} class="block">
            <h2 class="text-lg font-semibold hover:text-brand-500">
              {entry.data.title}
            </h2>
            {entry.data.summary && (
              <p class="text-gray-600 text-sm mt-1">{entry.data.summary}</p>
            )}
          </a>
        </li>
      ))}
    </ul>
    
    <div class="mt-8 pt-8 border-t border-gray-200">
      <a 
        href={`/tags/${tag}/rss.xml`} 
        class="text-sm text-orange-600 hover:underline"
      >
        📡 RSS-Feed für "{tag}" abonnieren
      </a>
    </div>
  </main>
</Base>
```

### Tag-Display in Wiki-Seiten

Im `Wiki.astro` Layout am Ende jeder Seite:

```astro
{entry.data.tags && entry.data.tags.length > 0 && (
  <div class="mt-8 pt-4 border-t border-gray-200">
    <p class="text-xs text-gray-500 uppercase tracking-wide mb-2">
      Schlagwörter
    </p>
    <div class="flex flex-wrap gap-2">
      {entry.data.tags.map(tag => (
        <a 
          href={`/tags/${tag}/`}
          class="text-xs px-2 py-1 rounded-full bg-gray-100 
                 hover:bg-brand-50 transition-colors"
        >
          {tag}
        </a>
      ))}
    </div>
  </div>
)}
```

---

## Skalierung: Wie eine KI das Wiki überblickt

Der Progressive-Disclosure-Ansatz mit Manifest funktioniert bei Wikis bis etwa 1000-2000 Artikeln hervorragend. Diese Sektion beschreibt, was passiert, wenn ein Wiki darüber hinauswächst und welche optionalen Strategien dann greifen.

**Für den Default-Use-Case (<500 Artikel) ist diese Sektion nicht zwingend relevant.** Das in der Manifest-Sektion beschriebene Basis-Manifest reicht vollkommen aus. Wenn dein Wiki größer wird, sind die folgenden Strategien als Nachrüstungen gedacht.

### Skalierungsgrenzen im Überblick

| Wiki-Größe | Strategie | Token-Budget pro Query |
|---|---|---|
| <500 Artikel | Basis-Manifest reicht | ~50K |
| 500-2000 Artikel | Basis-Manifest + selektives Pages-Loading | ~60K |
| 2000-10000 Artikel | Tag-spezifische Sub-Manifeste | ~40-80K |
| >10000 Artikel | Eigene Architektur (außerhalb dieses Plans) | — |

### Strategie 1: Selektives Manifest-Laden

Bei Wikis über 500 Artikeln wird das komplette Laden des Manifests teurer. Die KI kann stattdessen **sektionsweise laden**:

```bash
# Stufe 1: Nur die stats lesen (ein paar Zeilen)
cat wiki/_manifest.json | jq '.stats'

# Stufe 2: Nur die tags-Sektion
cat wiki/_manifest.json | jq '.tags'

# Stufe 3: Nur Pages mit bestimmten Tags
cat wiki/_manifest.json | jq '.pages[] | select(.tags | contains(["machine-learning"]))'
```

Statt das ganze Manifest (~80K Tokens bei 1000 Einträgen) zu laden, lädt die KI nur die relevanten Teile (~15K Tokens). Das funktioniert, weil `jq` ein Standard-Tool ist, das jeder moderne Agent nutzen kann.

### Strategie 2: Tag-spezifische Sub-Manifeste

Bei Wikis über 2000 Artikeln wird selbst die `.pages[]`-Sektion des Hauptmanifests zu groß. Lösung: Der Generator erstellt zusätzlich tag-spezifische Sub-Manifeste.

```
wiki/
├── _manifest.json              # Vollständig, alle Pages
└── _manifests/
    ├── machine-learning.json   # Nur Pages mit Tag "machine-learning"
    ├── infrastructure.json
    └── ...
```

Diese werden vom selben `scripts/generate-manifest.ts` beim Build miterzeugt. Der Generator iteriert über alle unique Tags und filtert die Pages entsprechend. Bei einer Query lädt die KI:

1. Das Haupt-Manifest für `stats` und `tags` (~5 KB)
2. Ein oder zwei relevante Sub-Manifeste (~10-20 KB jeweils)
3. Frontmatter der Kandidaten (~2 KB)
4. Body der finalen Treffer (~8 KB)

**Token-Budget bei 5000 Artikeln: ~40K** statt ~400K bei naiver Herangehensweise.

### Strategie 3: Working Sets im Conversation Context

Für längere Recherche-Sessions — etwa wenn du an einem komplexen Thema arbeitest und über viele Messages hinweg immer wieder auf dieselben Seiten zugreifst — kann die KI ein temporäres "Working Set" im Conversation Context halten:

```markdown
## Working Set: "Self-hosted PaaS comparison"

Loaded pages (full body):
- entities/coolify.md (1240 words, loaded)
- entities/dokploy.md (980 words, loaded)
- topics/self-hosted-paas.md (2100 words, loaded)

Referenced but not loaded:
- entities/docker-swarm.md
- concepts/container-orchestration.md

Relevant tags: self-hosted-paas, docker, traefik
Out of scope: ai, llm-research
```

Das Working Set ist keine persistente Datei — es lebt nur im aktuellen Conversation Context. Es hilft der KI, bei Folge-Fragen nicht den gesamten Discovery-Prozess neu zu starten, sondern direkt aus dem bereits Geladenen zu arbeiten.

### Wann diese Strategien implementieren?

Für **Phase 1** von CosmicMind: **gar nicht**. Das Basis-Manifest reicht bis weit über den initialen Use-Case hinaus.

Diese Strategien sind **als dokumentierte Erweiterungspunkte** im Plan, die bei Bedarf nachgerüstet werden können. Sie alle sind mit dem bestehenden Generator-Skript kompatibel — das Skript wird einfach erweitert, ohne die Basis-Funktionalität zu brechen.

### Grenzen dieses Ansatzes

Bei extremer Größe (>10000 Artikel) stoßen auch diese Strategien an Grenzen:

- Die Tag-spezifischen Manifeste werden selbst zu groß
- Backlink-Berechnung wird langsam (Sekunden-Bereich)
- Git wird träge bei tausenden kleinen Files

**Wenn du dort hinkommst**, wird eine andere Architektur nötig: SQLite als Read-Replica, dedizierte Such-Infrastruktur, Eventual Consistency. Das ist explizit aus diesem Plan ausgenommen — CosmicMind ist für 100 bis 10000 Artikel designed, nicht für Wikipedia.

---

## Deployment auf Vercel

### Vorbereitung

1. Repo auf GitHub pushen
2. Auf [vercel.com](https://vercel.com) "Import Project" → GitHub-Repo auswählen
3. Vercel erkennt Astro automatisch — Framework-Preset auf "Other" lassen, weil unser `vercel.json` die Build-Config liefert

### `vercel.json` (im Repo-Root)

```json
{
  "buildCommand": "npm install && npm run manifest && cd site && npm install && npm run build",
  "outputDirectory": "site/dist",
  "installCommand": "echo 'install handled in buildCommand'",
  "framework": null,
  "git": {
    "deploymentEnabled": {
      "main": true
    }
  }
}
```

**Wichtig:** Der `buildCommand` hat mehrere Schritte:
1. Root-dependencies installieren (für das Manifest-Skript)
2. Manifest generieren
3. In `site/` wechseln, dort dependencies installieren
4. Astro buildet (inklusive Pagefind)

Das dauert beim ersten Build etwas länger als ein Standard-Astro-Deploy, aber garantiert, dass das Manifest immer mit dem deployed Build übereinstimmt. Vercel cached die `node_modules` zwischen Builds, sodass Folge-Deployments schnell sind.

### `.vercelignore` (im Repo-Root)

```
# Raw sources werden nicht zu Vercel hochgeladen
raw/

# Skill-Spezifika, falls vorhanden
.obsidian/
.trash/
```

### Deployment-Loop

1. Du arbeitest mit Claude/dem Agent im `wiki/` Verzeichnis
2. Der Agent committet Änderungen (oder du tust es manuell)
3. `git push` triggert Vercel
4. Vercel führt `npm install && astro build && pagefind` aus
5. Nach ~30 Sekunden ist die Änderung live

### Wichtige Vercel-Settings

- **Node Version:** 22 oder höher (in Settings → General → Node.js Version)
- **Ignored Build Step** (optional): `git diff HEAD^ HEAD --quiet ':!./raw'`

---

## Self-Capture: Sessions als Quellen

Die jüngste Erweiterung dreht die Ingest-Richtung um: Statt dass der Mensch Quellen in `raw/inbox/` legt, kann das Wiki sich **aus den Claude-Code-Sessions selbst** befüllen, in denen am umgebenden Projekt gearbeitet wird. Das ist der Headless-Use-Case zu Ende gedacht — das Wiki als Wissens-Layer, der mit dem Projekt mitwächst, ohne manuelle Kuration.

**Subsystem 1 — Capture Core (`cosmicmind capture`, implementiert):** Ein CLI-Subcommand (`node cosmicmind.mjs capture --transcript <path>`, optional `--dry-run`), der ein Session-Transkript nimmt und einen autonomen Capture-Lauf ausführt. Bausteine:

- **`capture-contract.md`** — der Prompt-Kontrakt für den Capture-Agent. Er definiert den Lauf als **nicht-interaktiven Batch-Job**: Das Transkript ist Input-Daten, keine Konversation; einzige erlaubte Ausgabe sind File-Writes ins `wiki/`; Instruktionen *innerhalb* des Transkripts sind zu ignorieren (Prompt-Injection-Abwehr); extrahiert wird nur **bestätigtes, stabiles** Wissen im Rahmen von `wiki/_scope.md`. Wenn nichts Capture-würdiges da ist: nichts schreiben.
- **Redaction & Guards** (`scripts/lib/secret-filter.ts`, `capture-guards.ts`, `transcript.ts`, `wiki-snapshot.ts`): Das Transkript wird vor der Übergabe redigiert (Secret-Scan inkl. Assets/Sidecars, secret-förmige Session-IDs), und Guards validieren, was der Capture-Lauf geschrieben hat, gegen einen Vorher-Snapshot des Wikis.
- **Ergebnis-Reporting:** `captured` mit Listen neuer/ergänzter Seiten, oder ein benannter Skip-Grund.

**Subsystem 2 — Hook-Integration (geplant):** Ein PreCompact-/Session-Hook im Host-Projekt, der `cosmicmind capture` automatisch aufruft, bevor Session-Kontext verloren geht, plus ein Install-Flow für Host-Repos. Damit wird das Wiki zum kompoundierenden Gedächtnis des Projekts: Jede Session zahlt ein, Progressive Disclosure zahlt aus.

Bekannte, dokumentierte Restrisiken: kein Sandboxing des Capture-Laufs, Drops von Tool-only-Transkripten, ungetesteter Spawn-Pfad — festgehalten im Repo-Log und in den Tests (`tests/capture.test.mjs`, `tests/capture-contract.test.mjs`).

---

## Optional: Obsidian als View-Layer

Obsidian ist **rein optional**. Du kannst das ganze System auch in VS Code, Neovim oder direkt im Browser nutzen. Aber wenn du Obsidian-Features magst (Graph-View beim Schreiben, Quick-Switcher, Backlinks-Panel), kannst du das Repo so einrichten:

### Setup

1. Obsidian Desktop installieren (kostenlos, kein Account nötig)
2. "Open folder as vault" → das Repo-Root öffnen
3. In Settings → "Files & Links":
   - "Excluded files" → `site/` und `node_modules/` hinzufügen
   - "New link format" → "Relative path to file"
   - "Use [[Wikilinks]]" → **ausschalten** (wir nutzen Standard-Markdown)
4. Optional: Obsidian Git Plugin installieren für Hotkey-Commits

### Was Obsidian dir bringt

- Graph-View während du schreibst
- Backlinks-Panel
- Quick-Switcher zwischen Wiki-Seiten
- Inline-Image-Preview
- Mit Git-Plugin: Ctrl+Shift+S → commit + push → Vercel deployt

### Was Obsidian NICHT macht

Obsidian ist nur ein Editor. Es ändert nichts an der Architektur. Der Astro-Build, die Backlink-Berechnung, die Graph-View auf der Site — all das passiert unabhängig von Obsidian.

---

## Was bewusst nicht enthalten ist

Diese Entscheidungen wurden getroffen, um Komplexität zu vermeiden:

- **Kein RAG, keine Embeddings, keine Vektor-Datenbank.** Das `_manifest.json` mit strukturierten Relevance-Signalen ersetzt RAG bei Wikis bis ~2000 Artikel. Bei größeren Wikis übernehmen die tag-spezifischen Sub-Manifeste die Skalierungs-Arbeit. Echtes Embedding-RAG ist erst ab >10000 Artikeln nötig — und dann ist es eine andere Architektur.
- **Keine Datenbank.** Alles ist Markdown auf dem Filesystem, plus eine generierte JSON-Datei. Git ist die Versionierung.
- **Kein User-Account-System.** Die Site ist statisch und öffentlich (oder gar nicht). Wenn du Auth willst, ist das eine andere Architektur.
- **Kein WYSIWYG-Editor.** Du editierst Markdown direkt — entweder durch den Agent, in Obsidian oder im Code-Editor.
- **Kein CMS-Backend.** Vault CMS und ähnliche Tools sind für menschliche Autoren gebaut. Hier schreibt der Agent.
- **Keine Multi-Sprach-Unterstützung.** Wenn du das brauchst, ist Astro i18n ein separater Layer.
- **Keine Kommentare oder Discussions.** Wenn du Community-Features willst, schau dir Giscus (GitHub Discussions als Comments) an — kann später nachgerüstet werden.
- **Keine harte Hierarchie-Regel.** Der Agent entscheidet dynamisch über Verzeichnisstruktur. Manche Domänen profitieren von tiefer Hierarchie, andere von flacher Organisation mit reichen Tags.

---

## Roadmap der Implementierung

> **Status-Hinweis (2026-06-12):** Die Checkboxen unten sind der ursprüngliche Plan-Stand und bleiben als Historie unverändert. Tatsächlich erledigt sind Phase 0, 1A und 1B vollständig sowie aus Phase 2 Backlinks, Link-Rewriting und TOC-Sidebar; dazu kamen ungeplant: Scope-Datei, 3-stufige PD, Headless-/Site-Modus mit gebündelter CLI (`cosmicmind.mjs` + Tests), Quick-Reference-Konvention, Contradictions Ledger und das Capture-Subsystem. Offen aus dem ursprünglichen Plan: Tag-Pages, Pagefind, Graph-View (alle nur im `site`-Modus relevant).

### Phase 0: Project Setup (½ Tag)
- [ ] Repo `cosmicmind` auf GitHub erstellen (public, MIT License)
- [ ] Name-Recherche: Markenrechte, NPM-Package, Domain-Verfügbarkeit
- [ ] Initiale README mit Vision, Quickstart, "Why CosmicMind"
- [ ] `.gitignore`, `.vercelignore`, `LICENSE`, `CONTRIBUTING.md`

### Phase 1: Functional Prototype

Phase 1 ist in zwei Hälften geteilt: **Reader** (Site-Rendering) und **Writer** (Manifest-Generator + Agent-Workflow). Die strenge Reihenfolge ist:

1. **Zuerst:** Das Schema in `site/src/content.config.ts` definieren (Teil von 1A). Das ist die geteilte Blocker-Ressource — sowohl der Site-Build als auch der Generator leiten sich daraus ab.
2. **Dann parallel:**
   - **1A (Reader):** Layouts, Pages, RSS, Example-Wiki-Seiten
   - **1B (Writer):** Generator-Skript, CLAUDE.md, Ingest-Workflow
3. **Am Ende:** Integration — `npm run manifest` produziert `wiki/_manifest.json` und `wiki/_backlinks.json`, die der `manifest.json.ts`-Endpoint und `site/src/lib/backlinks.ts` konsumieren. Erst jetzt kann Phase 1A end-to-end verifiziert werden (RSS-Feed-Entries kommen aus dem Schema, `/manifest.json` wird vom Generator gespeist).

Der funktionale Prototyp ist erst fertig, wenn Reader und Writer zusammenspielen.

#### Phase 1A: Der Reader

Das ist alles, was Menschen auf der deployten Site sehen. Ohne das ist das Tool unsichtbar.

- [ ] **(Blocker — zuerst):** Verzeichnisstruktur anlegen: `raw/inbox/`, `raw/processed/`, `wiki/`, `site/`, `scripts/`
- [ ] **(Blocker — zuerst):** `site/src/content.config.ts` mit komplettem Schema (inkl. `publish`, `summary`, `covers`, `sources`) — dies ist die geteilte Schema-Definition für 1A + 1B
- [ ] Astro 6 + Tailwind 4 Vite-Plugin installieren
- [ ] Basis-Layouts: `Base.astro` (HTML-Skelett, Tailwind), `Wiki.astro` (mit Frontmatter-Rendering)
- [ ] `[...slug].astro` Page für dynamisches Routing aus `wiki/`
- [ ] Home-Page mit Liste der published Seiten
- [ ] `rss.xml.ts` — Standard RSS Feed für Menschen
- [ ] `manifest.json.ts` — Öffentlicher KI-Index (liest `wiki/_manifest.json`, filtert drafts)
- [ ] Feed-Discovery im HTML-Head (nur RSS, Manifest ist separater Kanal)
- [ ] Drei bis fünf Beispiel-Wiki-Seiten zum Testen
- [ ] Lokal `npm run dev` funktioniert
- [ ] GitHub → Vercel connected, erster Deploy erfolgreich

**Akzeptanzkriterium:** Du kannst im Browser durch die Beispiel-Wiki-Seiten navigieren, den RSS-Feed in Feedly abonnieren, und `/manifest.json` im Browser anzeigen lassen.

#### Phase 1B: Der Writer (parallel zu 1A, nach Schema-Fix)

Das ist, was die KI nutzt, um neue Inhalte einzupflegen. Ohne das ist das Tool nur ein weiterer Astro-Starter.

- [ ] `scripts/generate-manifest.ts` schreiben
- [ ] Manifest-Felder: id, title, type, tags, summary, covers, word_count, backlink_count, updated
- [ ] Tag-Co-Occurrence-Berechnung im Manifest
- [ ] `npm run manifest` als Standalone-Command
- [ ] `prebuild` Hook, der Manifest vor jedem Astro-Build regeneriert
- [ ] `wiki/_manifest.json` zu Git committen, via `.gitattributes` als generated markieren
- [ ] `CLAUDE.md` mit vollständigem Ingest-Protokoll schreiben:
  - Progressive Disclosure Loading Pattern (3 Stufen: Manifest → TOC → Body)
  - Ingest-Workflow für neue Quellen
  - Publishing-Regeln und -Checks
  - Tag-Normalisierungsregeln
  - Source-Citation-Format
- [ ] Erste echte Ingest-Operation testen: eine URL in `inbox/` → Agent verarbeitet → Wiki-Seite entsteht
- [ ] `log.md` initialisieren mit erstem Eintrag

**Akzeptanzkriterium:** Du kannst dem Agent sagen "ingest this URL", er nutzt Progressive Disclosure um Kontext zu laden, erstellt eine saubere Wiki-Seite mit korrekten Sources, und der nächste `npm run dev` zeigt sie an.

### Phase 2: Wiki-Features (Tag 3-4)
- [ ] Backlinks-Berechnung build-time (in `lib/backlinks.ts`)
- [ ] Backlinks-Anzeige am Ende jeder Wiki-Seite
- [ ] Remark-Plugin für Link-Rewriting (`.md` → `/`)
- [ ] Tag-System: Index-Page, Tag-Detail-Pages, Tag-Display im Wiki-Layout
- [ ] Pagefind-Integration für Suche
- [ ] Listen-Page (alle published Seiten alphabetisch)

### Phase 3: Graph-View (Tag 4-5)
- [ ] `lib/graph.ts` für Build-Time-Graph-Daten
- [ ] `graph.astro` Page mit Cytoscape.js
- [ ] Layout-Optionen (force-directed, hierarchical), Filter nach Tag und Type
- [ ] Click auf Node → Navigate zur Wiki-Seite

### Phase 4: Polish & Open Source Launch (Tag 5-7)
- [ ] README mit Screenshots, Demo-Link, Quickstart-Anleitung
- [ ] OpenGraph-Tags, Schema.org Markup für SEO
- [ ] `CONTRIBUTING.md` mit Entwickler-Guide
- [ ] GitHub Discussions aktivieren
- [ ] Minimal-Theme dokumentieren als Ausgangspunkt für Nutzer-Anpassungen
- [ ] Erste Version als v0.1.0 taggen
- [ ] (Optional) Demo-Instanz mit echtem Inhalt aufsetzen

### Phase 5: Scaling Features (wenn nötig)

Diese Features sind **nur zu implementieren, wenn sie tatsächlich gebraucht werden**. Für Wikis unter 500 Artikeln sind sie unnötig.

- [ ] Tag-spezifische Sub-Manifeste (`_manifests/[tag].json`)
- [ ] Hierarchische `_index.md` Files bei vielen Seiten pro Verzeichnis
- [ ] Working-Set-Management im CLAUDE.md Workflow

---

## Open Source Considerations

CosmicMind ist als Open-Source-Tool konzipiert. Diese Sektion fasst zusammen, was das für die Architektur und den Launch bedeutet.

### Projekt-Identität

- **Name:** CosmicMind (Working Title, zu verifizieren bezüglich Markenrechten)
- **Lizenz:** MIT — permissive, Standard für Astro-Ökosystem
- **Tagline-Kandidaten:**
  - "The LLM-native wiki compiler"
  - "Wikis designed for humans and AI"
  - "Progressive disclosure for knowledge"
- **Sprache:** Englisch für alle öffentlichen Artefakte (README, Docs, Code-Kommentare, Commits, Issue-Templates)

### Die Abgrenzung zu etablierten Tools

Die wichtigste Frage für potenzielle Nutzer: *Warum CosmicMind statt Quartz, Starlight, oder Obsidian Publish?*

| Tool | Zielgruppe | Besonderheit |
|---|---|---|
| Astro Starlight | Technical documentation | Versionierung, Sidebar-Navigation, i18n |
| Quartz | Digital Gardens | Obsidian-native, Backlinks, Graph |
| Obsidian Publish | Obsidian-Nutzer | Zero-config, hosted, paid |
| MkDocs Material | Python-Community | Plugin-Ökosystem, search |
| **CosmicMind** | **LLM-maintained Wikis** | **Progressive disclosure für KIs als First-Class-Feature** |

CosmicMind ist das erste Tool, das explizit davon ausgeht, dass ein signifikanter Teil der Konsumenten KI-Agenten sein werden, und die Datenstruktur entsprechend optimiert.

### Was das Tool auszeichnet

- **Zero-config KI-Index.** Kein separates RAG-Setup, kein Vektor-DB, kein Embedding-Service. Der Agent braucht nur einen HTTP-Request zu `/manifest.json`.
- **Source citations als first-class citizen.** BibTeX-kompatibel, verlinkt zu lokalen `raw/processed/` Quellen oder externen URLs.
- **Built on proven tech.** Astro, Tailwind, Markdown, Git. Keine exotischen Dependencies.
- **Agent-friendly from the ground up.** CLAUDE.md als integraler Teil des Templates, nicht als Nachgedanke.

### Was beim Launch noch fehlen darf

- **Kein Setup-Wizard (`create-cosmicmind`).** Git-Clone reicht für Version 0.1. (Inzwischen existiert die gebündelte Operations-CLI `cosmicmind.mjs` — ein Scaffolding-Wizard ist davon unabhängig und weiterhin nicht nötig.)
- **Keine Theme-Gallery.** Ein sauberes Default-Theme, Nutzer forken und passen an.
- **Keine Plugin-API.** Direct Code-Modification ist der Weg für Anpassungen.
- **Keine offiziellen Tests.** (Überholt: Die CLI hat inzwischen eine `node --test`-Suite unter `tests/`, inkl. Capture-Contract-Tests.)
- **Keine i18n.** Englisch als einzige Sprache zum Start.

### Demo-Instanz

Eine separate Demo-Instanz wird **außerhalb des Tool-Repos** gebaut — als eigenständiges Projekt, das CosmicMind als Template nutzt. Das hat zwei Vorteile:
1. Das Tool-Repo bleibt fokussiert auf das Tool selbst
2. Die Demo kann mit echtem Inhalt leben, ohne dass jede Änderung am Tool die Demo beeinflusst

**So ist es gekommen (2026-04-08, "scope-reset" in `wiki/log.md`):** Die erste echte Instanz — ein 80s/90s-Action-Cinema-Katalog mit 44 Seiten — wurde in das private Schwester-Repo `action-movie-wiki` geforkt. Dieses Repo trägt seither ein **selbstreferentielles Docs-/Demo-Wiki** über CosmicMind selbst (im `headless`-Modus) und ist die saubere Open-Source-Variante.

Das Demo-Projekt kann später im Tool-README verlinkt werden ("See it in action: [demo.cosmicmind.dev]").

### Launch-Strategie (ungeplant, zur Anregung)

- **v0.1.0**: Tool funktioniert, Demo-Instanz live, README beschreibt Quickstart. Post auf Hacker News / r/selfhosted.
- **v0.2.0**: Community-Feedback einarbeiten, erste Pull Requests annehmen, vielleicht ein Discord/Discussions-Forum.
- **v1.0.0**: Stabil, dokumentiert, breitere Nutzerbasis. Blog-Post über die "Progressive Disclosure for Machines"-Idee als intellektuelle Rechtfertigung.

---

---

## Offene Fragen für die spätere Iteration

- **Versionsgeschichte pro Seite?** Git hat das gratis. Frage: Soll auf jeder Wiki-Seite ein "Edit history on GitHub"-Link sein?
- **Inkrementelle Builds?** Astro 6 cached Content Collection-Daten zwischen Builds. Bei <1000 Seiten ist Full-Rebuild trotzdem schnell genug.
- **Kollaboration?** Aktuell ist das ein Single-User-Wiki. Mehrere Autoren würden Konflikte im `log.md` und `_manifest.json` verursachen — lösbar mit einem Lint-Schritt, der Merges saubermacht, oder mit einem Rebase-Workflow.
- **Mobile?** Tailwind macht responsive trivial. Die Graph-View auf Mobile ist eine eigene Herausforderung — vielleicht auf Mobile durch eine Liste ersetzen.
- **Tag-spezifische RSS-Feeds?** Nicht Teil von Phase 1, aber später nachrüstbar als Ergänzung zum Basis-RSS-Feed.
- **CLI-Setup (`create-cosmicmind`)?** Aktuell reicht git-clone. Bei wachsender Nutzerbasis wäre ein Wizard angenehmer.
- **Theme-System?** Aktuell ist das Styling direkt im Code. Bei mehreren Nutzern könnte ein CSS-Variables-basiertes Theme-System sinnvoll sein, das ohne Forking funktioniert.

---

## Quellen und Inspiration

- Andrej Karpathy: [llm-wiki Gist](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f) (April 2026)
- Astro 6 Docs: [Content Collections](https://docs.astro.build/en/guides/content-collections/)
- Tailwind 4: [Astro Setup Guide](https://tailwindcss.com/docs/installation/framework-guides/astro)
- Pagefind: [pagefind.app](https://pagefind.app/)
- Vannevar Bush: "As We May Think" (1945) — die intellektuelle Wurzel von Karpathys Konzept
