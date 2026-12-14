import { M as createLucideIcon, R as __toESM, o as require_jszip_min } from "./index-T1bP1gsa.js";
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Plus = createLucideIcon("plus", [["path", {
	d: "M5 12h14",
	key: "1ays0h"
}], ["path", {
	d: "M12 5v14",
	key: "s699le"
}]]);
// src/utils/officeExporters.ts
var import_jszip_min = /* @__PURE__ */ __toESM(require_jszip_min(), 1);
function escapeXml(str) {
	return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function triggerBlobDownload(blob, filename) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	window.setTimeout(() => URL.revokeObjectURL(url), 1e3);
}
/**
* Generates a valid OpenXML Word Document (.docx) with full UTF-8 / Kannada Unicode support.
*/
async function exportTextToDocx(title, bodyText, fontSizePt = 12) {
	const zip = new import_jszip_min.default();
	const halfPts = Math.max(16, Math.min(72, Math.round(fontSizePt * 2)));
	const paragraphs = bodyText.split(/\r?\n/);
	const titleXml = title.trim() ? `<w:p><w:r><w:rPr><w:b/><w:sz w:val="${halfPts + 10}"/><w:rFonts w:ascii="Noto Sans Kannada" w:hAnsi="Noto Sans Kannada" w:cs="Noto Sans Kannada"/></w:rPr><w:t xml:space="preserve">${escapeXml(title.trim())}</w:t></w:r></w:p>` : "";
	const bodyXml = paragraphs.map((p) => `<w:p><w:r><w:rPr><w:sz w:val="${halfPts}"/><w:rFonts w:ascii="Noto Sans Kannada" w:hAnsi="Noto Sans Kannada" w:cs="Noto Sans Kannada"/></w:rPr><w:t xml:space="preserve">${escapeXml(p)}</w:t></w:r></w:p>`).join("");
	zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`);
	zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
	zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${titleXml}
    ${bodyXml}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
  </w:body>
</w:document>`);
	return zip.generateAsync({
		type: "blob",
		mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	});
}
/**
* Generates a valid OpenXML PowerPoint Deck (.pptx) with full UTF-8 / Kannada Unicode support.
*/
async function exportSlidesToPptx(slides) {
	const zip = new import_jszip_min.default();
	const slideContentTypes = slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("\n  ");
	zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  ${slideContentTypes}
</Types>`);
	zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`);
	const presRels = slides.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join("\n  ");
	zip.file("ppt/_rels/presentation.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${presRels}
</Relationships>`);
	const sldIdLst = slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join("");
	zip.file("ppt/presentation.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldIdLst>${sldIdLst}</p:sldIdLst>
  <p:sldSz cx="9144000" cy="6858000" type="screen4x3"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`);
	slides.forEach((slide, i) => {
		const bgHex = (slide.bgColor || "#FFFFFF").replace("#", "").toUpperCase().slice(0, 6);
		const textHex = parseInt(bgHex.slice(0, 2), 16) < 100 ? "FFFFFF" : "0F172A";
		const bodyLines = slide.body.split(/\r?\n/).map((line) => `<a:p><a:r><a:rPr lang="kn-IN" sz="2000"><a:solidFill><a:srgbClr val="${textHex}"/></a:solidFill></a:rPr><a:t>${escapeXml(line)}</a:t></a:r></a:p>`).join("");
		zip.file(`ppt/slides/slide${i + 1}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="457200" y="457200"/><a:ext cx="8229600" cy="1143000"/></a:xfrm></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="kn-IN" sz="3600" b="1"><a:solidFill><a:srgbClr val="${textHex}"/></a:solidFill></a:rPr><a:t>${escapeXml(slide.title)}</a:t></a:r></a:p></p:txBody>
      </p:sp>
      <p:sp>
        <p:nvSpPr><p:cNvPr id="3" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="457200" y="1800000"/><a:ext cx="8229600" cy="4500000"/></a:xfrm></p:spPr>
        <p:txBody><a:bodyPr/><a:lstStyle/>${bodyLines}</p:txBody>
      </p:sp>
    </p:spTree>
  </p:cSld>
</p:sld>`);
	});
	return zip.generateAsync({
		type: "blob",
		mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
	});
}
var KANNADA_QUICK_CHARS = [
	"ಅ",
	"ಆ",
	"ಇ",
	"ಈ",
	"ಉ",
	"ಊ",
	"ಋ",
	"ಎ",
	"ಏ",
	"ಐ",
	"ಒ",
	"ಓ",
	"ಔ",
	"ಅಂ",
	"ಅಃ",
	"ಕ",
	"ಖ",
	"ಗ",
	"ಘ",
	"ಚ",
	"ಛ",
	"ಜ",
	"ಝ",
	"ಟ",
	"ಠ",
	"ಡ",
	"ಢ",
	"ಣ",
	"ತ",
	"ಥ",
	"ದ",
	"ಧ",
	"ನ",
	"ಪ",
	"ಫ",
	"ಬ",
	"ಭ",
	"ಮ",
	"ಯ",
	"ರ",
	"ಲ",
	"ವ",
	"ಶ",
	"ಷ",
	"ಸ",
	"ಹ",
	"ಳ",
	"್",
	"ಾ",
	"ಿ",
	"ೀ",
	"ು",
	"ೂ",
	"ೆ",
	"ೇ",
	"ೊ",
	"ೋ"
];
export { Plus as a, triggerBlobDownload as i, exportSlidesToPptx as n, exportTextToDocx as r, KANNADA_QUICK_CHARS as t };
