import { D as FileSpreadsheet, E as FileText, M as createLucideIcon, N as require_react, O as Download, R as __toESM, T as Image$1, a as readSpreadsheetFile, h as Trash2, i as exportRowsToXlsx, j as ArrowRight, n as require_jsx_runtime, o as require_jszip_min, r as exportRowsToCsv, u as parsePageRange, x as Presentation } from "./index-T1bP1gsa.js";
import { t as require_lib } from "./lib-5fvYpM3j.js";
import { a as Plus, i as triggerBlobDownload, n as exportSlidesToPptx, r as exportTextToDocx, t as KANNADA_QUICK_CHARS } from "./officeExporters-Br3MoI3w.js";
import { n as PDFDocument, r as degrees } from "./es-DKI06XX4.js";
import { n as getDocument, t as GlobalWorkerOptions } from "./pdf-BZ1srgAk.js";
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var ArrowLeft = createLucideIcon("arrow-left", [["path", {
	d: "m12 19-7-7 7-7",
	key: "1l729n"
}], ["path", {
	d: "M19 12H5",
	key: "x3x0zl"
}]]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Crop = createLucideIcon("crop", [["path", {
	d: "M6 2v14a2 2 0 0 0 2 2h14",
	key: "ron5a4"
}], ["path", {
	d: "M18 22V8a2 2 0 0 0-2-2H2",
	key: "7s9ehn"
}]]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var FileDown = createLucideIcon("file-down", [
	["path", {
		d: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z",
		key: "1rqfz7"
	}],
	["path", {
		d: "M14 2v4a2 2 0 0 0 2 2h4",
		key: "tnqrlb"
	}],
	["path", {
		d: "M12 18v-6",
		key: "17g6i2"
	}],
	["path", {
		d: "m9 15 3 3 3-3",
		key: "1npd3o"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var FilePlus2 = createLucideIcon("file-plus-2", [
	["path", {
		d: "M4 22h14a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v4",
		key: "1pf5j1"
	}],
	["path", {
		d: "M14 2v4a2 2 0 0 0 2 2h4",
		key: "tnqrlb"
	}],
	["path", {
		d: "M3 15h6",
		key: "4e2qda"
	}],
	["path", {
		d: "M6 12v6",
		key: "1u72j0"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Languages = createLucideIcon("languages", [
	["path", {
		d: "m5 8 6 6",
		key: "1wu5hv"
	}],
	["path", {
		d: "m4 14 6-6 2-3",
		key: "1k1g8d"
	}],
	["path", {
		d: "M2 5h12",
		key: "or177f"
	}],
	["path", {
		d: "M7 2h1",
		key: "1t2jsx"
	}],
	["path", {
		d: "m22 22-5-10-5 10",
		key: "don7ne"
	}],
	["path", {
		d: "M14 18h6",
		key: "1m8k6r"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Layers = createLucideIcon("layers", [
	["path", {
		d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z",
		key: "zw3jo"
	}],
	["path", {
		d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12",
		key: "1wduqc"
	}],
	["path", {
		d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17",
		key: "kqbvx6"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Minimize2 = createLucideIcon("minimize-2", [
	["path", {
		d: "m14 10 7-7",
		key: "oa77jy"
	}],
	["path", {
		d: "M20 10h-6V4",
		key: "mjg0md"
	}],
	["path", {
		d: "m3 21 7-7",
		key: "tjx5ai"
	}],
	["path", {
		d: "M4 14h6v6",
		key: "rmj7iw"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var RotateCw = createLucideIcon("rotate-cw", [["path", {
	d: "M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8",
	key: "1p45f6"
}], ["path", {
	d: "M21 3v5h-5",
	key: "1q7to0"
}]]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Scissors = createLucideIcon("scissors", [
	["circle", {
		cx: "6",
		cy: "6",
		r: "3",
		key: "1lh9wr"
	}],
	["path", {
		d: "M8.12 8.12 12 12",
		key: "1alkpv"
	}],
	["path", {
		d: "M20 4 8.12 15.88",
		key: "xgtan2"
	}],
	["circle", {
		cx: "6",
		cy: "18",
		r: "3",
		key: "fqmcym"
	}],
	["path", {
		d: "M14.8 14.8 20 20",
		key: "ptml3r"
	}]
]);
// src/components/PdfAndImageTools.tsx
var import_lib = /* @__PURE__ */ __toESM(require_lib(), 1);
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jszip_min = /* @__PURE__ */ __toESM(require_jszip_min(), 1);
var import_jsx_runtime = require_jsx_runtime();
GlobalWorkerOptions.workerSrc = new URL(new URL("pdf.worker.min-B5Yc7dP4.mjs", import.meta.url).href, "" + import.meta.url).toString();
var PdfAndImageTools = ({ activeTool }) => {
	const [mergeFiles, setMergeFiles] = (0, import_react.useState)([]);
	const [splitFile, setSplitFile] = (0, import_react.useState)(null);
	const [splitPagesTotal, setSplitPagesTotal] = (0, import_react.useState)(0);
	const [splitRange, setSplitRange] = (0, import_react.useState)("1-2");
	const [statusMsg, setStatusMsg] = (0, import_react.useState)(null);
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [compressFile, setCompressFile] = (0, import_react.useState)(null);
	const [compressQuality, setCompressQuality] = (0, import_react.useState)("balanced");
	const [compressStats, setCompressStats] = (0, import_react.useState)(null);
	const [arrangeFile, setArrangeFile] = (0, import_react.useState)(null);
	const [arrangePages, setArrangePages] = (0, import_react.useState)([]);
	const [jpgToPdfFiles, setJpgToPdfFiles] = (0, import_react.useState)([]);
	const [pdfToJpgFile, setPdfToJpgFile] = (0, import_react.useState)(null);
	const [exportedJpgs, setExportedJpgs] = (0, import_react.useState)([]);
	const [photoFile, setPhotoFile] = (0, import_react.useState)(null);
	const [photoSrc, setPhotoSrc] = (0, import_react.useState)(null);
	const [photoNatural, setPhotoNatural] = (0, import_react.useState)({
		w: 0,
		h: 0
	});
	const [cropPreset, setCropPreset] = (0, import_react.useState)("passport");
	const [cropBox, setCropBox] = (0, import_react.useState)({
		x: 10,
		y: 10,
		w: 80,
		h: 80
	});
	const [resizeW, setResizeW] = (0, import_react.useState)(413);
	const [resizeH, setResizeH] = (0, import_react.useState)(531);
	const [jpegQuality, setJpegQuality] = (0, import_react.useState)(90);
	const previewCanvasRef = (0, import_react.useRef)(null);
	(0, import_react.useEffect)(() => {
		setStatusMsg(null);
	}, [activeTool]);
	const handleMergePdfs = async () => {
		if (mergeFiles.length < 2) {
			setStatusMsg("Select at least 2 PDF files to merge.");
			return;
		}
		setBusy(true);
		setStatusMsg(null);
		try {
			const merged = await PDFDocument.create();
			for (const f of mergeFiles) {
				const src = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
				(await merged.copyPages(src, src.getPageIndices())).forEach((p) => merged.addPage(p));
			}
			const outBytes = await merged.save();
			triggerBlobDownload(new Blob([outBytes.buffer], { type: "application/pdf" }), `kb-merged-${Date.now()}.pdf`);
			setStatusMsg(`Merged ${mergeFiles.length} PDF files (${merged.getPageCount()} total pages).`);
		} catch (err) {
			setStatusMsg(err instanceof Error ? err.message : "PDF merge failed.");
		} finally {
			setBusy(false);
		}
	};
	const handleLoadSplitFile = async (file) => {
		setSplitFile(file);
		try {
			const count = (await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true })).getPageCount();
			setSplitPagesTotal(count);
			setSplitRange(count > 1 ? `1-${Math.min(2, count)}` : "1");
			setStatusMsg(null);
		} catch {
			setStatusMsg("Could not inspect PDF for splitting.");
		}
	};
	const handleSplitPdf = async () => {
		if (!splitFile) return;
		const parsed = parsePageRange(splitRange, splitPagesTotal || 1);
		if (!parsed.valid) {
			setStatusMsg(parsed.error || "Invalid page range.");
			return;
		}
		setBusy(true);
		setStatusMsg(null);
		try {
			const src = await PDFDocument.load(await splitFile.arrayBuffer(), { ignoreEncryption: true });
			const out = await PDFDocument.create();
			(await out.copyPages(src, parsed.pages.map((p) => p - 1))).forEach((p) => out.addPage(p));
			const bytes = await out.save();
			triggerBlobDownload(new Blob([bytes.buffer], { type: "application/pdf" }), `kb-split-${splitFile.name}`);
			setStatusMsg(`Extracted ${parsed.pages.length} page(s) successfully.`);
		} catch (err) {
			setStatusMsg(err instanceof Error ? err.message : "PDF split failed.");
		} finally {
			setBusy(false);
		}
	};
	const handleCompressPdf = async () => {
		if (!compressFile) return;
		setBusy(true);
		setStatusMsg(null);
		setCompressStats(null);
		try {
			const rawBuf = await compressFile.arrayBuffer();
			const scale = compressQuality === "maximum" ? .95 : 1.25;
			const quality = compressQuality === "maximum" ? .55 : .72;
			const pdfJsDoc = await getDocument({ data: new Uint8Array(rawBuf) }).promise;
			const outPdf = await PDFDocument.create();
			for (let i = 1; i <= pdfJsDoc.numPages; i++) {
				const page = await pdfJsDoc.getPage(i);
				const origVp = page.getViewport({ scale: 1 });
				const renderVp = page.getViewport({ scale });
				const canvas = document.createElement("canvas");
				canvas.width = Math.floor(renderVp.width);
				canvas.height = Math.floor(renderVp.height);
				const ctx = canvas.getContext("2d");
				if (!ctx) continue;
				await page.render({
					canvasContext: ctx,
					viewport: renderVp,
					canvas
				}).promise;
				const jpgDataUrl = canvas.toDataURL("image/jpeg", quality);
				const jpgBytes = await fetch(jpgDataUrl).then((r) => r.arrayBuffer());
				const embedded = await outPdf.embedJpg(jpgBytes);
				outPdf.addPage([origVp.width, origVp.height]).drawImage(embedded, {
					x: 0,
					y: 0,
					width: origVp.width,
					height: origVp.height
				});
			}
			const outBytes = await outPdf.save({ useObjectStreams: true });
			setCompressStats({
				before: compressFile.size,
				after: outBytes.byteLength
			});
			triggerBlobDownload(new Blob([outBytes.buffer], { type: "application/pdf" }), `compressed-${compressFile.name}`);
			setStatusMsg("Compressed PDF downloaded to your device.");
		} catch (err) {
			setStatusMsg(err instanceof Error ? err.message : "PDF compression failed.");
		} finally {
			setBusy(false);
		}
	};
	const handleLoadArrangePdf = async (file) => {
		setArrangeFile(file);
		setBusy(true);
		setStatusMsg(null);
		try {
			const buf = await file.arrayBuffer();
			const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
			const items = [];
			const maxRender = Math.min(doc.numPages, 40);
			for (let i = 1; i <= maxRender; i++) {
				const p = await doc.getPage(i);
				const vp = p.getViewport({ scale: .45 });
				const canvas = document.createElement("canvas");
				canvas.width = Math.floor(vp.width);
				canvas.height = Math.floor(vp.height);
				const ctx = canvas.getContext("2d");
				if (ctx) {
					await p.render({
						canvasContext: ctx,
						viewport: vp,
						canvas
					}).promise;
					items.push({
						originalIndex: i - 1,
						rotation: 0,
						thumbUrl: canvas.toDataURL("image/jpeg", .75)
					});
				}
			}
			setArrangePages(items);
		} catch (err) {
			setStatusMsg(err instanceof Error ? err.message : "Unable to load PDF pages.");
		} finally {
			setBusy(false);
		}
	};
	const handleSaveArrangedPdf = async () => {
		if (!arrangeFile || arrangePages.length === 0) return;
		setBusy(true);
		try {
			const src = await PDFDocument.load(await arrangeFile.arrayBuffer(), { ignoreEncryption: true });
			const out = await PDFDocument.create();
			for (const item of arrangePages) {
				const [copied] = await out.copyPages(src, [item.originalIndex]);
				if (item.rotation !== 0) {
					const existing = copied.getRotation().angle;
					copied.setRotation(degrees((existing + item.rotation) % 360));
				}
				out.addPage(copied);
			}
			const outBytes = await out.save();
			triggerBlobDownload(new Blob([outBytes.buffer], { type: "application/pdf" }), `rearranged-${arrangeFile.name}`);
			setStatusMsg("Saved rotated & rearranged PDF.");
		} catch (err) {
			setStatusMsg(err instanceof Error ? err.message : "Failed to export rearranged PDF.");
		} finally {
			setBusy(false);
		}
	};
	const handleJpgsToPdf = async () => {
		if (jpgToPdfFiles.length === 0) return;
		setBusy(true);
		setStatusMsg(null);
		try {
			const pdf = await PDFDocument.create();
			for (const file of jpgToPdfFiles) {
				const bytes = await file.arrayBuffer();
				const img = file.type === "image/png" || file.name.toLowerCase().endsWith(".png") ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
				const a4W = 595.28;
				const a4H = 841.89;
				const isLandscape = img.width > img.height;
				const pageW = isLandscape ? a4H : a4W;
				const pageH = isLandscape ? a4W : a4H;
				const page = pdf.addPage([pageW, pageH]);
				const scale = Math.min((pageW - 48) / img.width, (pageH - 48) / img.height);
				const drawW = img.width * scale;
				const drawH = img.height * scale;
				page.drawImage(img, {
					x: (pageW - drawW) / 2,
					y: (pageH - drawH) / 2,
					width: drawW,
					height: drawH
				});
			}
			const bytes = await pdf.save();
			triggerBlobDownload(new Blob([bytes.buffer], { type: "application/pdf" }), `kb-images-to-pdf-${Date.now()}.pdf`);
			setStatusMsg(`Converted ${jpgToPdfFiles.length} image(s) into a single A4 PDF.`);
		} catch (err) {
			setStatusMsg(err instanceof Error ? err.message : "JPG to PDF conversion failed.");
		} finally {
			setBusy(false);
		}
	};
	const handlePdfToJpgs = async () => {
		if (!pdfToJpgFile) return;
		setBusy(true);
		setStatusMsg(null);
		setExportedJpgs([]);
		try {
			const buf = await pdfToJpgFile.arrayBuffer();
			const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
			const results = [];
			for (let i = 1; i <= Math.min(doc.numPages, 30); i++) {
				const p = await doc.getPage(i);
				const vp = p.getViewport({ scale: 1.6 });
				const canvas = document.createElement("canvas");
				canvas.width = Math.floor(vp.width);
				canvas.height = Math.floor(vp.height);
				const ctx = canvas.getContext("2d");
				if (ctx) {
					await p.render({
						canvasContext: ctx,
						viewport: vp,
						canvas
					}).promise;
					results.push({
						page: i,
						dataUrl: canvas.toDataURL("image/jpeg", .92)
					});
				}
			}
			setExportedJpgs(results);
			setStatusMsg(`Rendered ${results.length} page(s) to JPG.`);
		} catch (err) {
			setStatusMsg(err instanceof Error ? err.message : "PDF to JPG failed.");
		} finally {
			setBusy(false);
		}
	};
	const handleDownloadAllJpgZip = async () => {
		if (exportedJpgs.length === 0) return;
		const zip = new import_jszip_min.default();
		for (const item of exportedJpgs) {
			const base64 = item.dataUrl.split(",")[1];
			zip.file(`page-${String(item.page).padStart(2, "0")}.jpg`, base64, { base64: true });
		}
		const blob = await zip.generateAsync({ type: "blob" });
		triggerBlobDownload(blob, "kb-pdf-pages-jpg.zip");
	};
	const handlePhotoUpload = (file) => {
		if (photoSrc) URL.revokeObjectURL(photoSrc);
		const url = URL.createObjectURL(file);
		setPhotoFile(file);
		setPhotoSrc(url);
		const img = new Image();
		img.onload = () => {
			setPhotoNatural({
				w: img.naturalWidth,
				h: img.naturalHeight
			});
			setCropBox({
				x: 5,
				y: 5,
				w: 90,
				h: 90
			});
		};
		img.src = url;
	};
	const applyCropPreset = (preset) => {
		setCropPreset(preset);
		if (preset === "passport") {
			setResizeW(413);
			setResizeH(531);
		} else if (preset === "square") {
			setResizeW(800);
			setResizeH(800);
		} else if (preset === "4x6") {
			setResizeW(1200);
			setResizeH(1800);
		} else if (preset === "a4") {
			setResizeW(1240);
			setResizeH(1754);
		}
	};
	(0, import_react.useEffect)(() => {
		if (activeTool !== "photo-crop" || !photoSrc || !previewCanvasRef.current) return;
		const canvas = previewCanvasRef.current;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		const img = new Image();
		img.onload = () => {
			canvas.width = Math.max(64, Math.min(2400, resizeW));
			canvas.height = Math.max(64, Math.min(2400, resizeH));
			const sx = cropBox.x / 100 * img.naturalWidth;
			const sy = cropBox.y / 100 * img.naturalHeight;
			const sw = Math.max(1, cropBox.w / 100 * img.naturalWidth);
			const sh = Math.max(1, cropBox.h / 100 * img.naturalHeight);
			ctx.fillStyle = "#FFFFFF";
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
		};
		img.src = photoSrc;
	}, [
		activeTool,
		photoSrc,
		cropBox,
		resizeW,
		resizeH
	]);
	const handleDownloadCroppedPhoto = (format) => {
		if (!previewCanvasRef.current) return;
		previewCanvasRef.current.toBlob((blob) => {
			if (!blob) return;
			triggerBlobDownload(blob, `kb-photo-${resizeW}x${resizeH}.${format === "image/png" ? "png" : "jpg"}`);
		}, format, jpegQuality / 100);
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6",
		children: [
			statusMsg && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900",
				children: statusMsg
			}),
			activeTool === "merge-split" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 lg:grid-cols-2 gap-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Layers, { className: "w-5 h-5 text-blue-600" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
								className: "text-base font-bold text-slate-900",
								children: "Merge Multiple PDFs"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-slate-600",
							children: "Combine multiple PDF files into one clean PDF document directly in your browser."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "file",
							accept: ".pdf",
							multiple: true,
							onChange: (e) => {
								if (e.target.files) setMergeFiles((p) => [...p, ...Array.from(e.target.files)]);
								e.target.value = "";
							},
							className: "block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800"
						}),
						mergeFiles.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
							className: "divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs",
							children: mergeFiles.map((f, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
								className: "flex items-center justify-between px-3 py-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "truncate font-medium text-slate-800",
									children: [
										idx + 1,
										". ",
										f.name
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
									type: "button",
									onClick: () => setMergeFiles((p) => p.filter((_, i) => i !== idx)),
									className: "text-slate-400 hover:text-red-600 p-1",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "w-3.5 h-3.5" })
								})]
							}, `${f.name}-${idx}`))
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							disabled: busy || mergeFiles.length < 2,
							onClick: handleMergePdfs,
							className: "inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300 min-h-[42px]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FilePlus2, { className: "w-4 h-4" }), busy ? "Merging…" : `Merge ${mergeFiles.length} PDF(s) & Download`]
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Scissors, { className: "w-5 h-5 text-blue-600" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
								className: "text-base font-bold text-slate-900",
								children: "Split / Extract PDF Pages"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-slate-600",
							children: "Extract exact pages or page ranges (e.g. 1-3, 6, 9-12) into a separate PDF file."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "file",
							accept: ".pdf",
							onChange: (e) => {
								if (e.target.files?.[0]) handleLoadSplitFile(e.target.files[0]);
							},
							className: "block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800"
						}),
						splitFile && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "text-xs text-slate-600 font-mono",
									children: [
										"Loaded: ",
										splitFile.name,
										" (",
										splitPagesTotal,
										" pages)"
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block text-xs font-semibold text-slate-700 mb-1",
									children: "Pages to Extract"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "text",
									value: splitRange,
									onChange: (e) => setSplitRange(e.target.value),
									placeholder: "e.g. 1-3, 5",
									className: "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									disabled: busy,
									onClick: handleSplitPdf,
									className: "inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 min-h-[42px]",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "w-4 h-4" }), busy ? "Extracting…" : "Split & Download PDF"]
								})
							]
						})
					]
				})]
			}),
			activeTool === "compress" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-5 max-w-2xl",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Minimize2, { className: "w-5 h-5 text-blue-600" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
							className: "text-base font-bold text-slate-900",
							children: "PDF Compression"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-slate-600",
						children: "Reduce large scanned PDF file sizes locally without uploading your private documents."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "file",
						accept: ".pdf",
						onChange: (e) => {
							if (e.target.files?.[0]) {
								setCompressFile(e.target.files[0]);
								setCompressStats(null);
							}
						},
						className: "block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid grid-cols-2 gap-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => setCompressQuality("balanced"),
							className: `rounded-xl border p-3.5 text-left text-xs ${compressQuality === "balanced" ? "border-blue-600 bg-blue-50/50 text-slate-900" : "border-slate-200 text-slate-600"}`,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "block font-semibold text-slate-900",
								children: "Balanced (Recommended)"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "mt-0.5 block",
								children: "Crisp print readability with smaller size"
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => setCompressQuality("maximum"),
							className: `rounded-xl border p-3.5 text-left text-xs ${compressQuality === "maximum" ? "border-blue-600 bg-blue-50/50 text-slate-900" : "border-slate-200 text-slate-600"}`,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "block font-semibold text-slate-900",
								children: "Maximum Compression"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "mt-0.5 block",
								children: "Smallest file size for email & portals"
							})]
						})]
					}),
					compressStats && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-mono tabular-nums text-emerald-900 flex flex-wrap gap-6",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
								"Original: ",
								(compressStats.before / 1024).toFixed(1),
								" KB"
							] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
								"Compressed: ",
								(compressStats.after / 1024).toFixed(1),
								" KB"
							] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
								"Change: ",
								Math.round((1 - compressStats.after / Math.max(1, compressStats.before)) * 100),
								"%"
							] })
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						disabled: busy || !compressFile,
						onClick: handleCompressPdf,
						className: "inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300 min-h-[42px]",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileDown, { className: "w-4 h-4" }), busy ? "Compressing PDF…" : "Compress & Download PDF"]
					})
				]
			}),
			activeTool === "rotate-reorder" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
							className: "text-base font-bold text-slate-900",
							children: "Rotate & Rearrange PDF Pages"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-slate-600",
							children: "Rotate individual pages by 90°, change page order, or delete unwanted pages."
						})] }), arrangePages.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							disabled: busy,
							onClick: handleSaveArrangedPdf,
							className: "inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 min-h-[40px]",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "w-4 h-4" }), "Download Updated PDF"]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "file",
						accept: ".pdf",
						onChange: (e) => {
							if (e.target.files?.[0]) handleLoadArrangePdf(e.target.files[0]);
						},
						className: "block w-full max-w-md text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
					}),
					arrangePages.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4",
						children: arrangePages.map((page, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col items-center gap-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "h-36 w-full flex items-center justify-center overflow-hidden bg-white rounded-lg border border-slate-200",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
										src: page.thumbUrl,
										alt: `Page ${page.originalIndex + 1}`,
										style: { transform: `rotate(${page.rotation}deg)` },
										className: "max-h-32 max-w-full object-contain transition-transform"
									})
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "text-[11px] font-mono text-slate-600",
									children: [
										"Pos #",
										idx + 1,
										" (Orig ",
										page.originalIndex + 1,
										")"
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-1",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											disabled: idx === 0,
											"aria-label": "Move page left",
											onClick: () => setArrangePages((prev) => {
												const next = [...prev];
												[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
												return next;
											}),
											className: "p-1.5 rounded border border-slate-300 bg-white text-slate-700 disabled:opacity-30",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { className: "w-3.5 h-3.5" })
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											"aria-label": "Rotate page 90 degrees",
											onClick: () => setArrangePages((prev) => prev.map((p, i) => i === idx ? {
												...p,
												rotation: (p.rotation + 90) % 360
											} : p)),
											className: "p-1.5 rounded border border-slate-300 bg-white text-blue-700",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCw, { className: "w-3.5 h-3.5" })
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											disabled: idx === arrangePages.length - 1,
											"aria-label": "Move page right",
											onClick: () => setArrangePages((prev) => {
												const next = [...prev];
												[next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
												return next;
											}),
											className: "p-1.5 rounded border border-slate-300 bg-white text-slate-700 disabled:opacity-30",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { className: "w-3.5 h-3.5" })
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											"aria-label": "Delete page",
											onClick: () => setArrangePages((prev) => prev.filter((_, i) => i !== idx)),
											className: "p-1.5 rounded border border-slate-300 bg-white text-red-600",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "w-3.5 h-3.5" })
										})
									]
								})
							]
						}, `${page.originalIndex}-${idx}`))
					})
				]
			}),
			activeTool === "jpg-pdf" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 lg:grid-cols-2 gap-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Image$1, { className: "w-5 h-5 text-blue-600" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
								className: "text-base font-bold text-slate-900",
								children: "JPG / PNG to PDF"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-slate-600",
							children: "Convert multiple photos or scanned pages into one neatly centered A4 PDF."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "file",
							accept: ".jpg,.jpeg,.png",
							multiple: true,
							onChange: (e) => {
								if (e.target.files) setJpgToPdfFiles((p) => [...p, ...Array.from(e.target.files)]);
								e.target.value = "";
							},
							className: "block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
						}),
						jpgToPdfFiles.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-xs font-mono text-slate-700",
							children: [jpgToPdfFiles.length, " image(s) queued for PDF conversion."]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busy || jpgToPdfFiles.length === 0,
								onClick: handleJpgsToPdf,
								className: "rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300",
								children: busy ? "Converting…" : "Convert to PDF & Download"
							}), jpgToPdfFiles.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setJpgToPdfFiles([]),
								className: "rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700",
								children: "Clear"
							})]
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "w-5 h-5 text-blue-600" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
								className: "text-base font-bold text-slate-900",
								children: "PDF to JPG Images"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-slate-600",
							children: "Render each page of a PDF into high-resolution JPG images (download individually or as ZIP)."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "file",
							accept: ".pdf",
							onChange: (e) => {
								if (e.target.files?.[0]) {
									setPdfToJpgFile(e.target.files[0]);
									setExportedJpgs([]);
								}
							},
							className: "block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								disabled: busy || !pdfToJpgFile,
								onClick: handlePdfToJpgs,
								className: "rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300",
								children: busy ? "Rendering…" : "Convert PDF to JPG"
							}), exportedJpgs.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: handleDownloadAllJpgZip,
								className: "rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700",
								children: [
									"Download All (",
									exportedJpgs.length,
									") as ZIP"
								]
							})]
						}),
						exportedJpgs.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "grid grid-cols-3 gap-2 pt-2",
							children: exportedJpgs.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", {
								href: item.dataUrl,
								download: `page-${item.page}.jpg`,
								className: "rounded-lg border border-slate-200 p-1.5 hover:border-blue-500 text-center",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
									src: item.dataUrl,
									alt: `Page ${item.page}`,
									className: "h-24 w-full object-contain"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
									className: "mt-1 block text-[11px] font-mono text-slate-600",
									children: ["Page ", item.page]
								})]
							}, item.page))
						})
					]
				})]
			}),
			activeTool === "photo-crop" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-6",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Crop, { className: "w-5 h-5 text-blue-600" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
							className: "text-base font-bold text-slate-900",
							children: "Photo Cropping & Resizing"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "file",
						accept: "image/*",
						onChange: (e) => {
							if (e.target.files?.[0]) handlePhotoUpload(e.target.files[0]);
						},
						className: "block w-full max-w-md text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
					}),
					photoFile && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid grid-cols-1 lg:grid-cols-12 gap-6 items-start",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "lg:col-span-5 space-y-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-xs font-semibold text-slate-700 mb-1.5",
									children: "Size Presets"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "flex flex-wrap gap-1.5",
									children: [
										["passport", "Passport (35×45mm)"],
										["square", "Square (800px)"],
										["4x6", "4×6 Photo"],
										["a4", "A4 (150 DPI)"],
										["free", "Custom"]
									].map(([id, label]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => applyCropPreset(id),
										className: `rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${cropPreset === id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`,
										children: label
									}, id))
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "grid grid-cols-2 gap-3 text-xs",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "block font-semibold text-slate-700 mb-1",
										children: "Output Width (px)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "number",
										min: 64,
										max: 2400,
										value: resizeW,
										onChange: (e) => setResizeW(Number(e.target.value) || 400),
										className: "w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
									})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "block font-semibold text-slate-700 mb-1",
										children: "Output Height (px)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "number",
										min: 64,
										max: 2400,
										value: resizeH,
										onChange: (e) => setResizeH(Number(e.target.value) || 400),
										className: "w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
									})] })]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-2.5 text-xs",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											className: "block",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "font-semibold text-slate-700",
												children: [
													"Crop Left (",
													cropBox.x,
													"%)"
												]
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												type: "range",
												min: 0,
												max: 80,
												value: cropBox.x,
												onChange: (e) => setCropBox((b) => ({
													...b,
													x: Number(e.target.value),
													w: Math.min(b.w, 100 - Number(e.target.value))
												})),
												className: "w-full"
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											className: "block",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "font-semibold text-slate-700",
												children: [
													"Crop Top (",
													cropBox.y,
													"%)"
												]
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												type: "range",
												min: 0,
												max: 80,
												value: cropBox.y,
												onChange: (e) => setCropBox((b) => ({
													...b,
													y: Number(e.target.value),
													h: Math.min(b.h, 100 - Number(e.target.value))
												})),
												className: "w-full"
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											className: "block",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "font-semibold text-slate-700",
												children: [
													"Crop Width (",
													cropBox.w,
													"%)"
												]
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												type: "range",
												min: 10,
												max: 100 - cropBox.x,
												value: cropBox.w,
												onChange: (e) => setCropBox((b) => ({
													...b,
													w: Number(e.target.value)
												})),
												className: "w-full"
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											className: "block",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "font-semibold text-slate-700",
												children: [
													"Crop Height (",
													cropBox.h,
													"%)"
												]
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												type: "range",
												min: 10,
												max: 100 - cropBox.y,
												value: cropBox.h,
												onChange: (e) => setCropBox((b) => ({
													...b,
													h: Number(e.target.value)
												})),
												className: "w-full"
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											className: "block",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "font-semibold text-slate-700",
												children: [
													"JPG Quality (",
													jpegQuality,
													"%)"
												]
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												type: "range",
												min: 40,
												max: 100,
												value: jpegQuality,
												onChange: (e) => setJpegQuality(Number(e.target.value)),
												className: "w-full"
											})]
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-wrap gap-2 pt-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => handleDownloadCroppedPhoto("image/jpeg"),
										className: "rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700",
										children: "Download JPG"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => handleDownloadCroppedPhoto("image/png"),
										className: "rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50",
										children: "Download PNG"
									})]
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "lg:col-span-7 flex flex-col items-center rounded-xl border border-slate-200 bg-slate-100 p-4",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "text-xs font-mono text-slate-500 mb-3 tabular-nums",
								children: [
									"Source ",
									photoNatural.w,
									"×",
									photoNatural.h,
									"px → Output ",
									resizeW,
									"×",
									resizeH,
									"px"
								]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("canvas", {
								ref: previewCanvasRef,
								className: "max-h-[420px] max-w-full rounded border border-slate-300 bg-white shadow-xs"
							})]
						})]
					})
				]
			})
		]
	});
};
// src/components/FreeToolsSuite.tsx
var TOOL_TABS = [
	{
		id: "word",
		label: "Word Editor",
		icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileText, { className: "w-4 h-4" })
	},
	{
		id: "excel",
		label: "Excel Editor",
		icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileSpreadsheet, { className: "w-4 h-4" })
	},
	{
		id: "powerpoint",
		label: "PowerPoint",
		icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Presentation, { className: "w-4 h-4" })
	},
	{
		id: "merge-split",
		label: "PDF Merge & Split",
		icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Layers, { className: "w-4 h-4" })
	},
	{
		id: "compress",
		label: "PDF Compress",
		icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Minimize2, { className: "w-4 h-4" })
	},
	{
		id: "rotate-reorder",
		label: "Rotate & Reorder",
		icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCw, { className: "w-4 h-4" })
	},
	{
		id: "jpg-pdf",
		label: "JPG ↔ PDF",
		icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Image$1, { className: "w-4 h-4" })
	},
	{
		id: "photo-crop",
		label: "Photo Crop",
		icon: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Crop, { className: "w-4 h-4" })
	}
];
var FreeToolsSuite = () => {
	const [activeTool, setActiveTool] = (0, import_react.useState)("word");
	const [showKannadaPad, setShowKannadaPad] = (0, import_react.useState)(true);
	const [wordTitle, setWordTitle] = (0, import_react.useState)("KB Smart Print — Document / ಕನ್ನಡ ದಾಖಲೆ");
	const [wordContent, setWordContent] = (0, import_react.useState)("Type in English or Kannada Unicode (ಕನ್ನಡ ಯುನಿಕೋಡ್).\n\nನಮಸ್ಕಾರ! ಇದು KB Smart Print ಉಚಿತ ಡಾಕ್ಯುಮೆಂಟ್ ಎಡಿಟರ್ ಆಗಿದೆ.\nEdit your document and download it as a standard .docx file.");
	const [wordFontSize, setWordFontSize] = (0, import_react.useState)(14);
	const [wordAlign, setWordAlign] = (0, import_react.useState)("left");
	const [sheetRows, setSheetRows] = (0, import_react.useState)([
		[
			"Item / ವಿವರ",
			"Quantity",
			"Rate (₹)",
			"Total (₹)"
		],
		[
			"A4 Project Print",
			"50",
			"2",
			"=B2*C2"
		],
		[
			"Spiral Binding",
			"2",
			"40",
			"=B3*C3"
		],
		[
			"Colour Cover Sheet",
			"4",
			"10",
			"=B4*C4"
		]
	]);
	const [slides, setSlides] = (0, import_react.useState)([{
		id: "slide-1",
		title: "Project Overview / ಯೋಜನೆಯ ವಿವರ",
		body: "• Key objectives and milestones\n• ಕನ್ನಡ ಮತ್ತು ಇಂಗ್ಲಿಷ್ ಪಠ್ಯ ಬೆಂಬಲ\n• Ready for clean PPTX export",
		bgColor: "#FFFFFF"
	}, {
		id: "slide-2",
		title: "Summary & Next Steps",
		body: "• Review final metrics\n• Export .pptx directly to your device",
		bgColor: "#0F172A"
	}]);
	const [activeSlideIdx, setActiveSlideIdx] = (0, import_react.useState)(0);
	const insertKannadaChar = (ch) => {
		if (activeTool === "word") setWordContent((prev) => prev + ch);
		else if (activeTool === "powerpoint") setSlides((prev) => prev.map((s, idx) => idx === activeSlideIdx ? {
			...s,
			body: s.body + ch
		} : s));
		else if (activeTool === "excel") setSheetRows((prev) => {
			const next = prev.map((r) => [...r]);
			if (next[0]) next[0][0] = (next[0][0] || "") + ch;
			return next;
		});
	};
	const evaluateCell = (raw) => {
		if (!raw || !raw.startsWith("=")) return raw;
		const expr = raw.slice(1).trim().toUpperCase();
		const cellRefToVal = (ref) => {
			const m = ref.match(/^([A-Z]+)(\d+)$/);
			if (!m) return 0;
			const col = m[1].charCodeAt(0) - 65;
			const row = Number(m[2]) - 1;
			const val = sheetRows[row]?.[col];
			if (!val) return 0;
			const num = Number(val.startsWith("=") ? evaluateCell(val) : val);
			return Number.isFinite(num) ? num : 0;
		};
		const sumMatch = expr.match(/^SUM\(([A-Z]+\d+):([A-Z]+\d+)\)$/);
		if (sumMatch) {
			const c1 = sumMatch[1].charCodeAt(0) - 65;
			const r1 = Number(sumMatch[1].slice(1)) - 1;
			const c2 = sumMatch[2].charCodeAt(0) - 65;
			const r2 = Number(sumMatch[2].slice(1)) - 1;
			let total = 0;
			for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
				const val = sheetRows[r]?.[c] || "0";
				const n = Number(val.startsWith("=") ? evaluateCell(val) : val);
				if (Number.isFinite(n)) total += n;
			}
			return total.toFixed(2);
		}
		const binMatch = expr.match(/^([A-Z]+\d+)\s*([+\-*/])\s*([A-Z]+\d+)$/);
		if (binMatch) {
			const a = cellRefToVal(binMatch[1]);
			const b = cellRefToVal(binMatch[3]);
			if (binMatch[2] === "+") return String(Number((a + b).toFixed(2)));
			if (binMatch[2] === "-") return String(Number((a - b).toFixed(2)));
			if (binMatch[2] === "*") return String(Number((a * b).toFixed(2)));
			if (binMatch[2] === "/") return b !== 0 ? String(Number((a / b).toFixed(2))) : "ERR";
		}
		return raw;
	};
	const handleImportDocx = async (file) => {
		try {
			const res = await import_lib.extractRawText({ arrayBuffer: await file.arrayBuffer() });
			setWordTitle(file.name.replace(/\.docx?$/i, ""));
			setWordContent(res.value || "");
		} catch {}
	};
	const handleExportDocx = async () => {
		const blob = await exportTextToDocx(wordTitle, wordContent, wordFontSize);
		triggerBlobDownload(blob, `${wordTitle.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40) || "document"}.docx`);
	};
	const handleImportExcel = async (file) => {
		try {
			const { rows } = await readSpreadsheetFile(file);
			if (rows.length > 0) setSheetRows(rows);
		} catch {}
	};
	const handleExportExcel = async (format) => {
		const evaluated = sheetRows.map((row) => row.map((c) => evaluateCell(c)));
		if (format === "csv") triggerBlobDownload(exportRowsToCsv(evaluated), "kb-spreadsheet.csv");
		else {
			const blob = await exportRowsToXlsx(evaluated, "Sheet1");
			triggerBlobDownload(blob, "kb-spreadsheet.xlsx");
		}
	};
	const handleExportPptx = async () => {
		const blob = await exportSlidesToPptx(slides);
		triggerBlobDownload(blob, "kb-presentation.pptx");
	};
	const currentSlide = slides[activeSlideIdx] || slides[0];
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-slate-500",
						children: "Standalone Digital Suite · English & Kannada Unicode · Never auto-added to print cart"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-slate-900",
						children: "Free Document & PDF Tools"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "mt-1 text-sm text-slate-600 max-w-2xl",
						children: "Create, edit, convert, compress, and organize files directly in your browser. All files download directly to your device and stay completely separate from your printing cart."
					})
				] }), (activeTool === "word" || activeTool === "excel" || activeTool === "powerpoint") && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => setShowKannadaPad((v) => !v),
					className: "inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 min-h-[40px] whitespace-nowrap",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Languages, { className: "w-4 h-4 text-blue-600" }), showKannadaPad ? "Hide Kannada Keypad" : "Show Kannada Keypad"]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-slate-100 border border-slate-200",
				children: TOOL_TABS.map((tab) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
					type: "button",
					onClick: () => setActiveTool(tab.id),
					className: `inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] ${activeTool === tab.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"}`,
					children: [tab.icon, tab.label]
				}, tab.id))
			}),
			showKannadaPad && (activeTool === "word" || activeTool === "excel" || activeTool === "powerpoint") && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border border-slate-200 bg-white p-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-xs font-semibold text-slate-700 mb-2",
					children: "Kannada Unicode Quick Characters (ಕನ್ನಡ ಅಕ್ಷರಗಳು) — click any character to insert"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "flex flex-wrap gap-1",
					children: KANNADA_QUICK_CHARS.map((ch) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => insertKannadaChar(ch),
						className: "kannada-text min-w-[34px] min-h-[34px] rounded-md border border-slate-200 bg-slate-50 text-sm font-medium text-slate-900 hover:bg-blue-50 hover:border-blue-300 transition-colors",
						children: ch
					}, ch))
				})]
			}),
			activeTool === "word" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center gap-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer",
									children: ["Import .docx", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "file",
										accept: ".docx",
										className: "hidden",
										onChange: (e) => {
											if (e.target.files?.[0]) handleImportDocx(e.target.files[0]);
										}
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
									value: wordFontSize,
									onChange: (e) => setWordFontSize(Number(e.target.value)),
									className: "rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-medium",
									children: [
										11,
										12,
										14,
										16,
										18,
										22
									].map((sz) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
										value: sz,
										children: [sz, " pt"]
									}, sz))
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "flex rounded-lg border border-slate-300 overflow-hidden",
									children: [
										"left",
										"center",
										"justify"
									].map((a) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => setWordAlign(a),
										className: `px-3 py-2 text-xs font-medium capitalize ${wordAlign === a ? "bg-slate-900 text-white" : "bg-white text-slate-700"}`,
										children: a
									}, a))
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: handleExportDocx,
								className: "inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 min-h-[38px]",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "w-3.5 h-3.5" }), "Download .docx"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => triggerBlobDownload(new Blob([`${wordTitle}\n\n${wordContent}`], { type: "text/plain;charset=utf-8" }), "kb-document.txt"),
								className: "rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[38px]",
								children: "Download .txt"
							})]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "text",
						value: wordTitle,
						onChange: (e) => setWordTitle(e.target.value),
						placeholder: "Document heading (English or ಕನ್ನಡ)",
						className: "kannada-text w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-base font-bold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
						rows: 14,
						value: wordContent,
						onChange: (e) => setWordContent(e.target.value),
						style: {
							fontSize: `${wordFontSize}px`,
							textAlign: wordAlign
						},
						className: "kannada-text w-full rounded-xl border border-slate-200 bg-white p-5 leading-relaxed text-slate-900 focus:border-blue-600 focus:outline-none"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-xs text-slate-500 tabular-nums",
						children: [
							wordContent.trim().split(/\s+/).filter(Boolean).length,
							" words · ",
							wordContent.length,
							" characters"
						]
					})
				]
			}),
			activeTool === "excel" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center gap-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer",
									children: ["Import .xlsx / .csv", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "file",
										accept: ".xlsx,.xls,.csv",
										className: "hidden",
										onChange: (e) => {
											if (e.target.files?.[0]) handleImportExcel(e.target.files[0]);
										}
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => setSheetRows((prev) => [...prev, Array(prev[0]?.length || 4).fill("")]),
									className: "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "w-3.5 h-3.5" }), "Add Row"]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => setSheetRows((prev) => prev.map((r) => [...r, ""])),
									className: "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "w-3.5 h-3.5" }), "Add Column"]
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
								type: "button",
								onClick: () => handleExportExcel("xlsx"),
								className: "inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "w-3.5 h-3.5" }), "Download .xlsx"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => handleExportExcel("csv"),
								className: "rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50",
								children: "Download .csv"
							})]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-xs text-slate-500",
						children: [
							"Supports formulas like ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
								className: "font-mono text-slate-800",
								children: "=B2*C2"
							}),
							" or",
							" ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
								className: "font-mono text-slate-800",
								children: "=SUM(D2:D4)"
							}),
							" and English/Kannada Unicode text."
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "overflow-x-auto rounded-xl border border-slate-200",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
							className: "w-full border-collapse text-xs tabular-nums",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
								className: "bg-slate-100 text-slate-500",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "w-10 border border-slate-200 py-1.5 text-center font-mono",
									children: "#"
								}), (sheetRows[0] || []).map((_, cIdx) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "border border-slate-200 py-1.5 text-center font-mono",
									children: String.fromCharCode(65 + cIdx)
								}, cIdx))]
							}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: sheetRows.map((row, rIdx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "border border-slate-200 bg-slate-50 text-center font-mono text-slate-400",
								children: rIdx + 1
							}), row.map((cell, cIdx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								className: "border border-slate-200 p-0",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "text",
									value: cell,
									onChange: (e) => {
										const val = e.target.value;
										setSheetRows((prev) => prev.map((r, ri) => ri === rIdx ? r.map((c, ci) => ci === cIdx ? val : c) : r));
									},
									className: `kannada-text w-full px-2.5 py-2 focus:bg-blue-50/40 focus:outline-none ${rIdx === 0 ? "font-semibold bg-slate-50" : ""}`
								}), cell.startsWith("=") && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "bg-emerald-50 px-2.5 py-0.5 text-[11px] font-mono text-emerald-800",
									children: ["= ", evaluateCell(cell)]
								})]
							}, cIdx))] }, rIdx)) })]
						})
					})
				]
			}),
			activeTool === "powerpoint" && currentSlide && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => {
								const nextSlide = {
									id: `slide-${Date.now()}`,
									title: `Slide ${slides.length + 1}`,
									body: "• Add your bullet points here",
									bgColor: "#FFFFFF"
								};
								setSlides((prev) => [...prev, nextSlide]);
								setActiveSlideIdx(slides.length);
							},
							className: "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "w-3.5 h-3.5" }), "Add Slide"]
						}), slides.length > 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => {
								setSlides((prev) => prev.filter((_, i) => i !== activeSlideIdx));
								setActiveSlideIdx((i) => Math.max(0, i - 1));
							},
							className: "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "w-3.5 h-3.5" }), "Delete Slide"]
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: handleExportPptx,
						className: "inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "w-3.5 h-3.5" }),
							"Download .pptx (",
							slides.length,
							" slides)"
						]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid grid-cols-1 lg:grid-cols-12 gap-6",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "lg:col-span-3 space-y-2",
						children: slides.map((s, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "button",
							onClick: () => setActiveSlideIdx(idx),
							className: `w-full text-left rounded-xl border p-3 transition-colors ${idx === activeSlideIdx ? "border-blue-600 bg-blue-50/40" : "border-slate-200 bg-white hover:bg-slate-50"}`,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "text-[11px] font-mono text-slate-500",
								children: ["Slide ", idx + 1]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "kannada-text mt-0.5 text-xs font-semibold text-slate-900 truncate",
								children: s.title || "Untitled slide"
							})]
						}, s.id))
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "lg:col-span-9 space-y-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								style: { backgroundColor: currentSlide.bgColor },
								className: `rounded-xl border border-slate-300 p-8 min-h-[260px] flex flex-col justify-center ${currentSlide.bgColor === "#0F172A" || currentSlide.bgColor === "#1E3A8A" ? "text-white" : "text-slate-900"}`,
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
									className: "kannada-text text-2xl font-bold",
									children: currentSlide.title
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "kannada-text mt-4 whitespace-pre-wrap text-sm leading-relaxed opacity-90",
									children: currentSlide.body
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-1 sm:grid-cols-2 gap-4",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block text-xs font-semibold text-slate-700 mb-1",
									children: "Slide Title"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "text",
									value: currentSlide.title,
									onChange: (e) => setSlides((prev) => prev.map((s, i) => i === activeSlideIdx ? {
										...s,
										title: e.target.value
									} : s)),
									className: "kannada-text w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block text-xs font-semibold text-slate-700 mb-1",
									children: "Slide Background Theme"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "flex gap-2",
									children: [
										"#FFFFFF",
										"#F1F5F9",
										"#0F172A",
										"#1E3A8A"
									].map((hex) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => setSlides((prev) => prev.map((s, i) => i === activeSlideIdx ? {
											...s,
											bgColor: hex
										} : s)),
										style: { backgroundColor: hex },
										"aria-label": `Set slide background ${hex}`,
										className: `w-9 h-9 rounded-lg border-2 ${currentSlide.bgColor === hex ? "border-blue-600" : "border-slate-300"}`
									}, hex))
								})] })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "block text-xs font-semibold text-slate-700 mb-1",
								children: "Slide Content (English or ಕನ್ನಡ)"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
								rows: 5,
								value: currentSlide.body,
								onChange: (e) => setSlides((prev) => prev.map((s, i) => i === activeSlideIdx ? {
									...s,
									body: e.target.value
								} : s)),
								className: "kannada-text w-full rounded-lg border border-slate-300 p-3 text-sm"
							})] })
						]
					})]
				})]
			}),
			activeTool !== "word" && activeTool !== "excel" && activeTool !== "powerpoint" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PdfAndImageTools, { activeTool })
		]
	});
};
export { FreeToolsSuite };
