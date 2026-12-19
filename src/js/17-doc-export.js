"use strict";
/* ═══════════════════════════════════════════════════════════════
   REAL DOCUMENT EXPORT — DOCX (OOXML in a ZIP) and PDF.

   Both writers are self-contained: no CDN, no new vendored library, and
   nothing to pre-cache. A document is parsed once into structured blocks,
   then rendered into a styled Word file or a paginated PDF. The old
   implementation saved HTML as `.doc` and opened the browser print dialog
   for "PDF"; these produce genuine, downloadable files.
   ═══════════════════════════════════════════════════════════════ */
const DOC_DATE = () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
/* ── Markdown → structured blocks ─────────────────────────────── */
function parseDocInline(text) {
    const runs = [];
    let buf = '';
    const flush = () => { if (buf) {
        runs.push({ text: buf });
        buf = '';
    } };
    const src = String(text == null ? '' : text);
    let i = 0;
    while (i < src.length) {
        /* inline code */
        if (src[i] === '`') {
            const end = src.indexOf('`', i + 1);
            if (end > i + 1) {
                flush();
                runs.push({ text: src.slice(i + 1, end), code: true });
                i = end + 1;
                continue;
            }
        }
        /* image → show its alt text as a normal link */
        if (src[i] === '!' && src[i + 1] === '[') {
            i++;
            continue;
        }
        /* links */
        if (src[i] === '[') {
            const lb = src.indexOf(']', i + 1);
            if (lb > i && src[lb + 1] === '(') {
                const rb = src.indexOf(')', lb + 2);
                if (rb > lb) {
                    flush();
                    const href = src.slice(lb + 2, rb);
                    for (const r of parseDocInline(src.slice(i + 1, lb)))
                        runs.push({ ...r, href });
                    i = rb + 1;
                    continue;
                }
            }
        }
        /* bold */
        const pair = src.slice(i, i + 2);
        if (pair === '**' || pair === '__') {
            const end = src.indexOf(pair, i + 2);
            if (end > i + 2) {
                flush();
                for (const r of parseDocInline(src.slice(i + 2, end)))
                    runs.push({ ...r, bold: true });
                i = end + 2;
                continue;
            }
        }
        /* italic */
        if (src[i] === '*' || src[i] === '_') {
            const end = src.indexOf(src[i], i + 1);
            if (end > i + 1) {
                flush();
                for (const r of parseDocInline(src.slice(i + 1, end)))
                    runs.push({ ...r, italic: true });
                i = end + 1;
                continue;
            }
        }
        buf += src[i];
        i++;
    }
    flush();
    return runs;
}
function parseDocBlocks(content) {
    const lines = String(content || '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let para = [];
    let list = null;
    let code = null;
    const flushPara = () => { if (para.length) {
        blocks.push({ kind: 'para', runs: parseDocInline(para.join(' ')) });
        para = [];
    } };
    const flushList = () => { if (list) {
        blocks.push({ kind: 'list', ordered: list.ordered, items: list.items });
        list = null;
    } };
    const cells = line => line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map(c => c.trim());
    const isSep = line => /^\|[\s:|-]+\|$/.test(line);
    for (let i = 0; i < lines.length; i++) {
        const t = lines[i].trim();
        if (code) {
            if (/^```/.test(t)) {
                blocks.push({ kind: 'code', text: code.join('\n') });
                code = null;
            }
            else
                code.push(lines[i]);
            continue;
        }
        if (/^```/.test(t)) {
            flushPara();
            flushList();
            code = [];
            continue;
        }
        if (!t) {
            flushPara();
            flushList();
            continue;
        }
        const h = /^(#{1,4})\s+(.*)$/.exec(t);
        if (h) {
            flushPara();
            flushList();
            blocks.push({ kind: 'heading', level: h[1].length, runs: parseDocInline(h[2]) });
            continue;
        }
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
            flushPara();
            flushList();
            blocks.push({ kind: 'rule' });
            continue;
        }
        const ul = /^[-*+]\s+(.*)$/.exec(t);
        if (ul) {
            flushPara();
            if (!list || list.ordered) {
                flushList();
                list = { ordered: false, items: [] };
            }
            list.items.push(parseDocInline(ul[1]));
            continue;
        }
        const ol = /^\d+[.)]\s+(.*)$/.exec(t);
        if (ol) {
            flushPara();
            if (!list || !list.ordered) {
                flushList();
                list = { ordered: true, items: [] };
            }
            list.items.push(parseDocInline(ol[1]));
            continue;
        }
        const q = /^>\s?(.*)$/.exec(t);
        if (q) {
            flushPara();
            flushList();
            blocks.push({ kind: 'quote', runs: parseDocInline(q[1]) });
            continue;
        }
        if (/^\|.*\|$/.test(t)) {
            flushPara();
            flushList();
            const tableLines = [t];
            while (i + 1 < lines.length && /^\s*\|/.test(lines[i + 1]))
                tableLines.push(lines[++i].trim());
            const head = cells(tableLines[0]);
            const body = tableLines.slice(1).filter(l => !isSep(l));
            blocks.push({
                kind: 'table',
                head: head.map(parseDocInline),
                rows: body.map(l => cells(l).map(parseDocInline)),
            });
            continue;
        }
        flushList();
        para.push(t);
    }
    flushPara();
    flushList();
    if (code)
        blocks.push({ kind: 'code', text: code.join('\n') });
    return blocks;
}
function docPlain(runs) { return runs.map(r => r.text).join(''); }
/* ════════════════════════════════════════
   ZIP writer (STORE method) — the container format used by .docx
   ════════════════════════════════════════ */
const ZIP_CRC = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
    }
    return table;
})();
function zipCrc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++)
        c = ZIP_CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}
function zipBlob(files, mime) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    for (const file of files) {
        const name = enc.encode(file.name);
        const data = file.data;
        const crc = zipCrc32(data);
        const local = new Uint8Array(30 + name.length);
        const lv = new DataView(local.buffer);
        lv.setUint32(0, 0x04034B50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0, true);
        lv.setUint16(8, 0, true); /* stored, not deflated */
        lv.setUint16(10, 0, true);
        lv.setUint16(12, 0, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, data.length, true);
        lv.setUint32(22, data.length, true);
        lv.setUint16(26, name.length, true);
        lv.setUint16(28, 0, true);
        local.set(name, 30);
        parts.push(local, data);
        const cd = new Uint8Array(46 + name.length);
        const cv = new DataView(cd.buffer);
        cv.setUint32(0, 0x02014B50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, 0, true);
        cv.setUint16(14, 0, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, data.length, true);
        cv.setUint32(24, data.length, true);
        cv.setUint16(28, name.length, true);
        cv.setUint16(30, 0, true);
        cv.setUint16(32, 0, true);
        cv.setUint16(34, 0, true);
        cv.setUint16(36, 0, true);
        cv.setUint32(38, 0, true);
        cv.setUint32(42, offset, true);
        cd.set(name, 46);
        central.push(cd);
        offset += local.length + data.length;
    }
    const cdSize = central.reduce((n, c) => n + c.length, 0);
    const end = new Uint8Array(22);
    const ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end], { type: mime });
}
/* ════════════════════════════════════════
   DOCX — a styled OOXML package
   ════════════════════════════════════════ */
function docxEsc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&apos;')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}
function docxRuns(runs, rels) {
    return runs.map(r => {
        /* CT_RPr children must be in schema order: rFonts, b, i, color, shd. */
        let props = '';
        if (r.code)
            props += '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>';
        if (r.bold)
            props += '<w:b/>';
        if (r.italic)
            props += '<w:i/>';
        if (r.code)
            props += '<w:color w:val="3F3A30"/><w:shd w:fill="F2F0EB"/>';
        let xml = `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${docxEsc(r.text)}</w:t></w:r>`;
        if (r.href) {
            let id = rels.get(r.href);
            if (!id) {
                id = 'rId' + (100 + rels.size);
                rels.set(r.href, id);
            }
            xml = `<w:hyperlink r:id="${id}">${xml}</w:hyperlink>`;
        }
        return xml;
    }).join('');
}
function docxPara(runs, style, rels, extra = '') {
    const pPr = (style || extra)
        ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr>`
        : '';
    return `<w:p>${pPr}${docxRuns(runs || [], rels)}</w:p>`;
}
const DOCX_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:color w:val="26241F"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60" w:line="260"/></w:pPr><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:sz w:val="52"/><w:color w:val="3F3A30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Subtitle"><w:name w:val="Subtitle"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="320"/></w:pPr><w:rPr><w:sz w:val="19"/><w:color w:val="8A7D68"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="320" w:after="120"/></w:pPr><w:rPr><w:b/><w:sz w:val="34"/><w:color w:val="6B6252"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="260" w:after="100"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/><w:color w:val="6B6252"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/><w:color w:val="4A4438"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:pBdr><w:left w:val="single" w:sz="18" w:space="10" w:color="B9AE99"/></w:pBdr><w:spacing w:before="120" w:after="160"/><w:ind w:left="360"/></w:pPr><w:rPr><w:i/><w:color w:val="5E584C"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="CodeBlock"><w:name w:val="Code Block"/><w:basedOn w:val="Normal"/><w:pPr><w:pBdr><w:top w:val="single" w:sz="4" w:space="6" w:color="DED8CA"/><w:left w:val="single" w:sz="4" w:space="6" w:color="DED8CA"/><w:bottom w:val="single" w:sz="4" w:space="6" w:color="DED8CA"/><w:right w:val="single" w:sz="4" w:space="6" w:color="DED8CA"/></w:pBdr><w:shd w:val="clear" w:fill="F4F2ED"/><w:spacing w:before="120" w:after="120" w:line="260"/><w:ind w:left="160" w:right="160"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/><w:color w:val="3F3A30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="420"/><w:spacing w:after="60"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/><w:jc w:val="center"/></w:pPr><w:rPr><w:sz w:val="17"/><w:color w:val="9A9284"/></w:rPr></w:style>
</w:styles>`;
const DOCX_NUMBERING = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="420" w:hanging="240"/></w:pPr><w:rPr><w:rFonts w:ascii="Symbol" w:hAnsi="Symbol"/></w:rPr></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="420" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
</w:numbering>`;
function buildDocxXml(title, blocks) {
    const rels = new Map();
    let body = '';
    body += docxPara([{ text: title, bold: true }], 'Title', rels);
    body += docxPara([{ text: 'Musa AI  ·  ' + DOC_DATE() }], 'Subtitle', rels);
    for (const b of blocks) {
        if (b.kind === 'heading') {
            const style = 'Heading' + Math.min(4, Math.max(1, b.level));
            body += docxPara(b.runs, style, rels);
        }
        else if (b.kind === 'para') {
            body += docxPara(b.runs, 'Normal', rels);
        }
        else if (b.kind === 'rule') {
            body += docxPara([], null, rels, '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="DED8CA"/></w:pBdr>');
        }
        else if (b.kind === 'quote') {
            body += docxPara(b.runs, 'Quote', rels);
        }
        else if (b.kind === 'code') {
            const lines = b.text.split('\n');
            lines.forEach((line, idx) => {
                body += docxPara([{ text: line, code: true }], 'CodeBlock', rels, idx === lines.length - 1 ? '' : '<w:spacing w:after="0"/>');
            });
        }
        else if (b.kind === 'list') {
            const numId = b.ordered ? '2' : '1';
            b.items.forEach(item => {
                const pPr = `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>`;
                body += docxPara(item, 'ListParagraph', rels, pPr);
            });
        }
        else if (b.kind === 'table') {
            const makeCell = (cell, head) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/>${head ? '<w:shd w:fill="F2F0EB"/>' : ''}</w:tcPr>${docxPara(cell, null, rels)}</w:tc>`;
            const headerRow = `<w:tr>${b.head.map(c => makeCell(c, true)).join('')}</w:tr>`;
            const bodyRows = b.rows.map(row => `<w:tr>${row.map(c => makeCell(c, false)).join('')}</w:tr>`).join('');
            /* CT_Tbl requires tblGrid between tblPr and the first row; without it
               Word reports the document as corrupt and offers to repair it. */
            const colCount = Math.max(1, (b.head && b.head.length) || 1);
            const tblGrid = `<w:tblGrid>${Array(colCount).fill('<w:gridCol w:w="' + Math.round(5000 / colCount) + '"/>').join('')}</w:tblGrid>`;
            body += `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="DED8CA"/><w:left w:val="single" w:sz="4" w:color="DED8CA"/><w:bottom w:val="single" w:sz="4" w:color="DED8CA"/><w:right w:val="single" w:sz="4" w:color="DED8CA"/><w:insideH w:val="single" w:sz="4" w:color="EBE6DA"/><w:insideV w:val="single" w:sz="4" w:color="EBE6DA"/></w:tblBorders></w:tblPr>${tblGrid}${headerRow}${bodyRows}</w:tbl>`;
            body += docxPara([], null, rels);
        }
    }
    const sectPr = '<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="720" w:footer="709" w:gutter="0"/></w:sectPr>';
    const document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<w:body>${body}${sectPr}</w:body></w:document>`;
    const relItems = [
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>',
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>',
    ];
    rels.forEach((id, href) => {
        relItems.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${docxEsc(href)}" TargetMode="External"/>`);
    });
    return { document, relItems };
}
function buildDocxBlob(title, content) {
    const enc = new TextEncoder();
    const blocks = parseDocBlocks(content);
    const built = buildDocxXml(title, blocks);
    const safeTitle = docxEsc(title);
    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`;
    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`;
    const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${built.relItems.join('')}</Relationships>`;
    const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:t xml:space="preserve">Musa AI  ·  Page </w:t></w:r><w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>`;
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const core = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${safeTitle}</dc:title><dc:creator>Musa AI</dc:creator><cp:lastModifiedBy>Musa AI</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`;
    const app = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Musa AI</Application><DocSecurity>0</DocSecurity><ScaleCrop>false</ScaleCrop><Company>Musa AI</Company><LinksUpToDate>false</LinksUpToDate><SharedDoc>false</SharedDoc><HyperlinksChanged>false</HyperlinksChanged><AppVersion>1.0000</AppVersion></Properties>`;
    const encXml = s => enc.encode(s);
    return zipBlob([
        { name: '[Content_Types].xml', data: encXml(contentTypes) },
        { name: '_rels/.rels', data: encXml(rootRels) },
        { name: 'word/document.xml', data: encXml(built.document) },
        { name: 'word/styles.xml', data: encXml(DOCX_STYLES) },
        { name: 'word/numbering.xml', data: encXml(DOCX_NUMBERING) },
        { name: 'word/_rels/document.xml.rels', data: encXml(docRels) },
        { name: 'word/footer1.xml', data: encXml(footer) },
        { name: 'docProps/core.xml', data: encXml(core) },
        { name: 'docProps/app.xml', data: encXml(app) },
    ], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}
/* ════════════════════════════════════════
   PDF — a small layout engine with core Type1 fonts
   ════════════════════════════════════════ */
const PDF_W = 595.28;
const PDF_H = 841.89;
const PDF_MARGIN = 54;
const PDF_BOTTOM = 58;
/* Standard 14 Helvetica advance widths for ASCII 32–126 (1/1000 em). */
const PDF_HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const PDF_HELV_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const PDF_WINANSI = {
    0x2018: 39, 0x2019: 39, 0x201C: 34, 0x201D: 34, 0x2014: 45, 0x2013: 45,
    0x2026: 46, 0x00A0: 32, 0x2192: 45, 0x2190: 45, 0x2713: 118, 0x2022: 149,
    0x2122: 153, 0x00A9: 169, 0x00AE: 174, 0x00B0: 176, 0x00E9: 233, 0x00E8: 232,
    0x00EA: 234, 0x00E7: 231, 0x00FC: 252, 0x00F1: 241, 0x00C9: 201, 0x00DF: 223,
};
function pdfHex(str) {
    let out = '';
    for (const ch of String(str == null ? '' : str)) {
        let c = ch.codePointAt(0);
        if (PDF_WINANSI[c] !== undefined)
            c = PDF_WINANSI[c];
        else if (c > 255 || c < 32)
            c = 63;
        out += c.toString(16).padStart(2, '0');
    }
    return '<' + out + '>';
}
function pdfWidth(text, font, size) {
    const mono = font === 'F4' || font === 'F5';
    const table = font === 'F2' || font === 'F5' ? PDF_HELV_BOLD : PDF_HELV;
    let w = 0;
    for (const ch of String(text)) {
        const c = ch.codePointAt(0);
        w += (mono || c < 32 || c > 126) ? 600 : table[c - 32];
    }
    return w / 1000 * size;
}
function pdfWrap(text, font, size, maxWidth) {
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const word of words) {
        const next = line ? line + ' ' + word : word;
        if (pdfWidth(next, font, size) <= maxWidth || !line) {
            /* Break a single word that is wider than the column. */
            if (pdfWidth(word, font, size) > maxWidth) {
                if (line) {
                    lines.push(line);
                    line = '';
                }
                let part = '';
                for (const ch of word) {
                    if (part && pdfWidth(part + ch, font, size) > maxWidth) {
                        lines.push(part);
                        part = '';
                    }
                    part += ch;
                }
                line = part;
            }
            else {
                line = next;
            }
        }
        else {
            lines.push(line);
            line = word;
        }
    }
    if (line)
        lines.push(line);
    return lines;
}
function buildPdfBlob(title, content) {
    const enc = new TextEncoder();
    const blocks = parseDocBlocks(content);
    const objects = [];
    const reserve = () => { objects.push(null); return objects.length; };
    const put = (id, s) => { objects[id - 1] = s; };
    const add = s => { objects.push(s); return objects.length; };
    const catalogId = reserve();
    const pagesId = reserve();
    const fonts = { F1: reserve(), F2: reserve(), F3: reserve(), F4: reserve(), F5: reserve() };
    const pageIds = [];
    let stream = '';
    let y = PDF_H - PDF_MARGIN;
    let pageNo = 0;
    const width = PDF_W - PDF_MARGIN * 2;
    const drawText = (text, x, baseline, size, font, color) => {
        stream += `BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x.toFixed(2)} ${baseline.toFixed(2)} Tm ${pdfHex(text)} Tj ET\n`;
    };
    const rect = (x, bottom, w, h, color) => {
        stream += `${color} rg ${x.toFixed(2)} ${bottom.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f\n`;
    };
    const rule = (x, at, w, color) => {
        stream += `${color} RG 0.7 w ${x.toFixed(2)} ${at.toFixed(2)} m ${(x + w).toFixed(2)} ${at.toFixed(2)} l S\n`;
    };
    const finishPage = () => {
        if (!stream)
            return;
        rule(PDF_MARGIN, 44, width, '0.87 0.85 0.81');
        drawText('MUSA AI', PDF_MARGIN, 30, 8, 'F2', '0.55 0.51 0.45');
        drawText('Page ' + (pageNo + 1), PDF_W - PDF_MARGIN - pdfWidth('Page ' + (pageNo + 1), 'F1', 8), 30, 8, 'F1', '0.55 0.51 0.45');
        const sid = add(`<< /Length ${enc.encode(stream).length} >>\nstream\n${stream}\nendstream`);
        const pid = add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PDF_W} ${PDF_H}] /Resources << /Font << /F1 ${fonts.F1} 0 R /F2 ${fonts.F2} 0 R /F3 ${fonts.F3} 0 R /F4 ${fonts.F4} 0 R /F5 ${fonts.F5} 0 R >> >> /Contents ${sid} 0 R >>`);
        pageIds.push(pid);
        stream = '';
        pageNo++;
    };
    const newPage = () => { finishPage(); y = PDF_H - PDF_MARGIN; };
    const need = space => { if (y - space < PDF_BOTTOM)
        newPage(); };
    /* Title block */
    drawText('MUSA AI  ·  DOCUMENT', PDF_MARGIN, y, 8, 'F2', '0.42 0.38 0.32');
    y -= 24;
    const titleLines = pdfWrap(title, 'F2', 21, width);
    for (const line of titleLines) {
        need(28);
        drawText(line, PDF_MARGIN, y, 21, 'F2', '0.20 0.19 0.16');
        y -= 27;
    }
    y -= 4;
    rule(PDF_MARGIN, y, width, '0.74 0.69 0.60');
    y -= 18;
    drawText(DOC_DATE(), PDF_MARGIN, y, 9, 'F1', '0.52 0.49 0.43');
    y -= 26;
    for (const b of blocks) {
        if (b.kind === 'heading') {
            const size = b.level === 1 ? 17 : b.level === 2 ? 13.5 : 11.5;
            need(size + 18);
            y -= b.level === 1 ? 14 : 10;
            for (const line of pdfWrap(docPlain(b.runs), 'F2', size, width)) {
                need(size + 6);
                drawText(line, PDF_MARGIN, y, size, 'F2', '0.42 0.38 0.32');
                y -= size + 5;
            }
            y -= 5;
        }
        else if (b.kind === 'para' || b.kind === 'quote') {
            const italic = b.kind === 'quote';
            const font = italic ? 'F3' : 'F1';
            const size = 10.5;
            if (italic)
                rect(PDF_MARGIN, y - 34, 2, 36, '0.74 0.69 0.60');
            const x = PDF_MARGIN + (italic ? 12 : 0);
            for (const line of pdfWrap(docPlain(b.runs), font, size, width - (italic ? 12 : 0))) {
                need(15);
                drawText(line, x, y, size, font, italic ? '0.37 0.34 0.30' : '0.13 0.12 0.11');
                y -= 15;
            }
            y -= 8;
        }
        else if (b.kind === 'list') {
            b.items.forEach((item, idx) => {
                const label = b.ordered ? String(idx + 1) + '.' : '•';
                need(16);
                drawText(label, PDF_MARGIN, y, 10, 'F1', '0.42 0.38 0.32');
                const lines = pdfWrap(docPlain(item), 'F1', 10.5, width - 22);
                for (const line of lines) {
                    need(15);
                    drawText(line, PDF_MARGIN + 22, y, 10.5, 'F1', '0.13 0.12 0.11');
                    y -= 15;
                }
            });
            y -= 7;
        }
        else if (b.kind === 'code') {
            const lines = [];
            for (const raw of b.text.split('\n')) {
                const wrapped = pdfWrap(raw || ' ', 'F4', 8.4, width - 20);
                lines.push(...(wrapped.length ? wrapped : ['']));
            }
            let blockH = lines.length * 12 + 14;
            if (blockH > PDF_H - PDF_MARGIN - PDF_BOTTOM)
                blockH = PDF_H - PDF_MARGIN - PDF_BOTTOM;
            need(blockH + 10);
            const bottom = y - blockH + 12;
            rect(PDF_MARGIN, bottom, width, blockH, '0.957 0.949 0.929');
            rect(PDF_MARGIN, bottom, 2, blockH, '0.73 0.68 0.59');
            let cy = y;
            for (const line of lines) {
                if (cy - 12 < PDF_BOTTOM) {
                    newPage();
                    cy = y;
                }
                drawText(line, PDF_MARGIN + 10, cy, 8.4, 'F4', '0.20 0.19 0.16');
                cy -= 12;
            }
            y = cy - 12;
        }
        else if (b.kind === 'rule') {
            need(16);
            y -= 6;
            rule(PDF_MARGIN, y, width, '0.87 0.85 0.81');
            y -= 12;
        }
        else if (b.kind === 'table') {
            const colCount = Math.max(b.head.length, ...b.rows.map(r => r.length));
            const colW = width / colCount;
            const rowY = y;
            rect(PDF_MARGIN, rowY - 18, width, 20, '0.957 0.949 0.929');
            b.head.forEach((cell, i) => drawText(pdfWrap(docPlain(cell), 'F2', 9.5, colW - 10)[0] || '', PDF_MARGIN + i * colW + 5, rowY - 4, 9.5, 'F2', '0.20 0.19 0.16'));
            y -= 22;
            b.rows.forEach(row => {
                need(20);
                row.forEach((cell, i) => drawText(pdfWrap(docPlain(cell), 'F1', 9.5, colW - 10)[0] || '', PDF_MARGIN + i * colW + 5, y, 9.5, 'F1', '0.13 0.12 0.11'));
                y -= 16;
                rule(PDF_MARGIN, y + 4, width, '0.91 0.89 0.85');
            });
            y -= 10;
        }
    }
    finishPage();
    if (!pageIds.length) {
        y = PDF_H - PDF_MARGIN;
        stream = ' ';
        finishPage();
    }
    put(catalogId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    put(pagesId, `<< /Type /Pages /Kids [${pageIds.map(id => id + ' 0 R').join(' ')}] /Count ${pageIds.length} >>`);
    put(fonts.F1, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    put(fonts.F2, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    put(fonts.F3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
    put(fonts.F4, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
    put(fonts.F5, '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>');
    let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offsets = [];
    objects.forEach((obj, i) => {
        offsets.push(enc.encode(pdf).length);
        pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
    });
    const xrefAt = enc.encode(pdf).length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach(o => { pdf += String(o).padStart(10, '0') + ' 00000 n \n'; });
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
    return new Blob([pdf], { type: 'application/pdf' });
}
/* ════════════════════════════════════════
   ODT — an OpenDocument Text package (also a ZIP)
   ════════════════════════════════════════ */
const ODT_AUTO_STYLES = `<style:style style:name="Standard" style:family="paragraph"><style:text-properties fo:font-family="&apos;Liberation Serif&apos;" fo:font-size="11pt" fo:color="#26241F"/></style:style>
<style:style style:name="Subtitle" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0.22in"/><style:text-properties fo:font-size="9.5pt" fo:color="#8A7D68"/></style:style>
<style:style style:name="Title" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0.04in"/><style:text-properties fo:font-size="26pt" fo:font-weight="bold" fo:color="#3F3A30"/></style:style>
<style:style style:name="Heading1" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="0.22in" fo:margin-bottom="0.08in"/><style:text-properties fo:font-size="17pt" fo:font-weight="bold" fo:color="#6B6252"/></style:style>
<style:style style:name="Heading2" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="0.18in" fo:margin-bottom="0.07in"/><style:text-properties fo:font-size="14pt" fo:font-weight="bold" fo:color="#6B6252"/></style:style>
<style:style style:name="Heading3" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="0.15in" fo:margin-bottom="0.06in"/><style:text-properties fo:font-size="12pt" fo:font-weight="bold" fo:color="#4A4438"/></style:style>
<style:style style:name="Heading4" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="0.12in" fo:margin-bottom="0.05in"/><style:text-properties fo:font-size="11pt" fo:font-weight="bold" fo:color="#4A4438"/></style:style>
<style:style style:name="Quote" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-left="0.25in" fo:border-left="2pt solid #B9AE99" fo:padding-left="0.12in"/><style:text-properties fo:font-style="italic" fo:color="#5E584C"/></style:style>
<style:style style:name="CodeBlock" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:background-color="#F4F2ED" fo:padding="0.08in" fo:border="0.5pt solid #DED8CA"/><style:text-properties style:font-name="Liberation Mono" fo:font-family="&apos;Liberation Mono&apos;" fo:font-size="9.5pt" fo:color="#3F3A30"/></style:style>
<style:style style:name="Rule" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-top="0.1in" fo:margin-bottom="0.1in" fo:border-bottom="0.5pt solid #DED8CA"/></style:style>
<style:style style:name="TableHead" style:family="table-cell"><style:table-cell-properties fo:background-color="#F2F0EB" fo:border="0.5pt solid #DED8CA" fo:padding="0.06in"/><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="TableCell" style:family="table-cell"><style:table-cell-properties fo:border="0.5pt solid #EBE6DA" fo:padding="0.06in"/></style:style>
<style:style style:name="Bold" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="Italic" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
<style:style style:name="Code" style:family="text"><style:text-properties style:font-name="Liberation Mono" fo:font-family="&apos;Liberation Mono&apos;" fo:background-color="#F2F0EB" fo:color="#3F3A30"/></style:style>
<style:style style:name="Link" style:family="text"><style:text-properties fo:color="#6B6252" style:text-underline-style="solid"/></style:style>
<text:list-style style:name="BulletList"><text:list-level-style-bullet text:level="1" text:bullet-char="•"><style:list-level-properties text:space-before="0.25in" text:min-label-width="0.2in"/></text:list-level-style-bullet></text:list-style>
<text:list-style style:name="NumberList"><text:list-level-style-number text:level="1" style:num-format="1"><style:list-level-properties text:space-before="0.25in" text:min-label-width="0.2in"/></text:list-level-style-number></text:list-style>`;
function odtRuns(runs) {
    return runs.map(r => {
        const raw = String(r.text == null ? '' : r.text);
        const lead = (raw.match(/^ +/) || [''])[0].length;
        let text = lead ? `<text:s text:c="${lead}"/>` + docxEsc(raw.slice(lead)) : docxEsc(raw);
        if (r.code)
            text = `<text:span text:style-name="Code">${text}</text:span>`;
        if (r.bold)
            text = `<text:span text:style-name="Bold">${text}</text:span>`;
        if (r.italic)
            text = `<text:span text:style-name="Italic">${text}</text:span>`;
        if (r.href)
            text = `<text:a xlink:href="${docxEsc(r.href)}" text:style-name="Link">${text}</text:a>`;
        return text;
    }).join('');
}
function buildOdtBlob(title, content) {
    const enc = new TextEncoder();
    const blocks = parseDocBlocks(content);
    let body = '';
    body += `<text:h text:outline-level="1" text:style-name="Title">${docxEsc(title)}</text:h>`;
    body += `<text:p text:style-name="Subtitle">Musa AI · ${DOC_DATE()}</text:p>`;
    blocks.forEach((b, index) => {
        if (b.kind === 'heading') {
            const level = Math.min(4, Math.max(1, b.level));
            body += `<text:h text:outline-level="${level}" text:style-name="Heading${level}">${odtRuns(b.runs)}</text:h>`;
        }
        else if (b.kind === 'para') {
            body += `<text:p text:style-name="Standard">${odtRuns(b.runs)}</text:p>`;
        }
        else if (b.kind === 'quote') {
            body += `<text:p text:style-name="Quote">${odtRuns(b.runs)}</text:p>`;
        }
        else if (b.kind === 'rule') {
            body += '<text:p text:style-name="Rule"/>';
        }
        else if (b.kind === 'code') {
            b.text.split('\n').forEach(line => {
                body += `<text:p text:style-name="CodeBlock">${odtRuns([{ text: line, code: true }])}</text:p>`;
            });
        }
        else if (b.kind === 'list') {
            const style = b.ordered ? 'NumberList' : 'BulletList';
            body += `<text:list text:style-name="${style}">`;
            b.items.forEach(item => {
                body += `<text:list-item><text:p text:style-name="Standard">${odtRuns(item)}</text:p></text:list-item>`;
            });
            body += '</text:list>';
        }
        else if (b.kind === 'table') {
            const cols = Math.max(b.head.length, ...b.rows.map(r => r.length));
            body += `<table:table table:name="Table${index + 1}">`;
            for (let c = 0; c < cols; c++)
                body += '<table:table-column table:number-columns-repeated="1"/>';
            const cell = (runs, style) => `<table:table-cell table:style-name="${style}"><text:p text:style-name="Standard">${odtRuns(runs)}</text:p></table:table-cell>`;
            body += `<table:table-row>${b.head.map(c => cell(c, 'TableHead')).join('')}</table:table-row>`;
            b.rows.forEach(row => {
                body += `<table:table-row>${row.map(c => cell(c, 'TableCell')).join('')}</table:table-row>`;
            });
            body += '</table:table>';
        }
    });
    const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" office:version="1.2">
<office:automatic-styles>${ODT_AUTO_STYLES}</office:automatic-styles>
<office:body><office:text>${body}</office:text></office:body>
</office:document-content>`;
    const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
<office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="21cm" fo:page-height="29.7cm" style:print-orientation="portrait" fo:margin-top="2cm" fo:margin-bottom="2cm" fo:margin-left="2cm" fo:margin-right="2cm"/></style:page-layout></office:automatic-styles>
<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"/></office:master-styles>
</office:document-styles>`;
    const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
<manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>
<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;
    const meta = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2"><office:meta><dc:title>${docxEsc(title)}</dc:title><dc:creator>Musa AI</dc:creator><meta:creation-date>${new Date().toISOString()}</meta:creation-date></office:meta></office:document-meta>`;
    return zipBlob([
        { name: 'mimetype', data: enc.encode('application/vnd.oasis.opendocument.text') },
        { name: 'META-INF/manifest.xml', data: enc.encode(manifest) },
        { name: 'content.xml', data: enc.encode(contentXml) },
        { name: 'styles.xml', data: enc.encode(stylesXml) },
        { name: 'meta.xml', data: enc.encode(meta) },
    ], 'application/vnd.oasis.opendocument.text');
}
/* ════════════════════════════════════════
   DOWNLOAD ENTRY POINTS
   ════════════════════════════════════════ */
function saveDocFile(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function downloadWordDoc(title, content) {
    try {
        toast('Building Word document…', '');
        saveDocFile(buildDocxBlob(title, content), dlsanitize(title, '.docx'));
        toast('Word document downloaded', 'ok');
    }
    catch (e) {
        devLog('DOCX export failed: ' + ((e && e.message) || e), 'err');
        toast('Could not build the Word document', 'err');
    }
}
function downloadPdfDoc(title, content) {
    try {
        toast('Building PDF…', '');
        saveDocFile(buildPdfBlob(title, content), dlsanitize(title, '.pdf'));
        toast('PDF downloaded', 'ok');
    }
    catch (e) {
        devLog('PDF export failed: ' + ((e && e.message) || e), 'err');
        toast('Could not build the PDF', 'err');
    }
}
function downloadOdtDoc(title, content) {
    try {
        toast('Building ODT document…', '');
        saveDocFile(buildOdtBlob(title, content), dlsanitize(title, '.odt'));
        toast('ODT document downloaded', 'ok');
    }
    catch (e) {
        devLog('ODT export failed: ' + ((e && e.message) || e), 'err');
        toast('Could not build the ODT document', 'err');
    }
}
