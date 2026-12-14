import { A as CircleCheck, M as createLucideIcon, N as require_react, R as __toESM, _ as Search, b as Printer, c as safeReadJson, d as require_browser, g as ShieldCheck, l as formatINR, n as require_jsx_runtime, s as apiUrl, v as RefreshCw } from "./index-T1bP1gsa.js";
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Clock = createLucideIcon("clock", [["path", {
	d: "M12 6v6l4 2",
	key: "mmk7yg"
}], ["circle", {
	cx: "12",
	cy: "12",
	r: "10",
	key: "1mglay"
}]]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var ShieldAlert = createLucideIcon("shield-alert", [
	["path", {
		d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
		key: "oel41y"
	}],
	["path", {
		d: "M12 8v4",
		key: "1got3b"
	}],
	["path", {
		d: "M12 16h.01",
		key: "1drbdi"
	}]
]);
// src/components/OrderTrackingView.tsx
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_browser = /* @__PURE__ */ __toESM(require_browser(), 1);
var import_jsx_runtime = require_jsx_runtime();
var OrderTrackingView = ({ initialOrderId = "" }) => {
	const [query, setQuery] = (0, import_react.useState)(initialOrderId);
	const [orders, setOrders] = (0, import_react.useState)([]);
	const [upiUri, setUpiUri] = (0, import_react.useState)("");
	const [upiQr, setUpiQr] = (0, import_react.useState)("");
	const [pickupQr, setPickupQr] = (0, import_react.useState)("");
	const [loading, setLoading] = (0, import_react.useState)(false);
	const [error, setError] = (0, import_react.useState)(null);
	const [utrValue, setUtrValue] = (0, import_react.useState)("");
	const [utrFeedback, setUtrFeedback] = (0, import_react.useState)(null);
	const runSearch = async (searchStr) => {
		const trimmed = searchStr.trim();
		if (!trimmed) return;
		setLoading(true);
		setError(null);
		setUtrFeedback(null);
		try {
			const param = trimmed.toUpperCase().startsWith("KB-") ? `orderId=${encodeURIComponent(trimmed.toUpperCase())}` : `phone=${encodeURIComponent(trimmed)}`;
			const res = await fetch(apiUrl(`/api/orders/track?${param}`));
			const data = await safeReadJson(res);
			if (!res.ok) throw new Error(data.error || "No matching orders found.");
			setOrders(data.orders || []);
			setUpiUri(data.upiUri || "");
		} catch (err) {
			setOrders([]);
			setError(err instanceof Error ? err.message : "Unable to track order.");
		} finally {
			setLoading(false);
		}
	};
	(0, import_react.useEffect)(() => {
		if (initialOrderId) {
			setQuery(initialOrderId);
			runSearch(initialOrderId);
		}
	}, [initialOrderId]);
	(0, import_react.useEffect)(() => {
		if (!upiUri) {
			setUpiQr("");
			return;
		}
		import_browser.toDataURL(upiUri, {
			width: 200,
			margin: 1
		}).then(setUpiQr).catch(() => setUpiQr(""));
	}, [upiUri]);
	(0, import_react.useEffect)(() => {
		if (!orders[0]) {
			setPickupQr("");
			return;
		}
		import_browser.toDataURL(`KB-PICKUP:${orders[0].id}`, {
			width: 160,
			margin: 1
		}).then(setPickupQr).catch(() => setPickupQr(""));
	}, [orders]);
	const handleSubmitUtr = async (orderId) => {
		setUtrFeedback(null);
		try {
			const res = await fetch(apiUrl(`/api/orders/${encodeURIComponent(orderId)}/submit-utr`), {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ utr: utrValue })
			});
			const data = await safeReadJson(res);
			if (!res.ok) throw new Error(data.error || "Could not submit UTR.");
			setUtrFeedback(data.message || "UTR submitted.");
			setUtrValue("");
			runSearch(orderId);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to submit UTR.");
		}
	};
	const getStatusLabel = (order) => {
		if (order.paymentStatus === "REFUNDED") return "Refunded";
		if (order.paymentStatus === "AWAITING_PAYMENT") return "Awaiting UPI Payment";
		if (order.paymentStatus === "SUBMITTED_PENDING_VERIFICATION") return "Payment Submitted — Awaiting Bank Verification";
		if (order.printStatus === "QUEUED_AGENT_OFFLINE") return "Payment Verified — Queued (Shop PC Offline)";
		if (order.printStatus === "QUEUED") return "Payment Verified — In Active Print Queue";
		if (order.printStatus === "PRINTING") return "Printing at Branch";
		if (order.printStatus === "COMPLETED") return "Printed & Ready for Pickup";
		if (order.printStatus === "FAILED") return "Printer Attention Needed";
		return order.printStatus;
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8 space-y-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "border-b border-slate-200 pb-5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-2xl sm:text-3xl font-bold tracking-tight text-slate-900",
					children: "Track Your Print Order"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-1 text-sm text-slate-600",
					children: "Enter your unique Order ID (e.g. KB-20261214-1234) to view live payment verification and printer queue progress."
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: (e) => {
					e.preventDefault();
					runSearch(query);
				},
				className: "flex flex-col sm:flex-row gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "relative flex-1",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, { className: "w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
						type: "text",
						value: query,
						onChange: (e) => setQuery(e.target.value),
						placeholder: "Enter Order ID (e.g. KB-20261214-1234)",
						className: "w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 py-3 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "submit",
					disabled: loading,
					className: "rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition-colors min-h-[46px] whitespace-nowrap",
					children: loading ? "Searching…" : "Track Order"
				})]
			}),
			error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700",
				children: error
			}),
			utrFeedback && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800",
				children: utrFeedback
			}),
			orders.length === 0 && !loading && !error && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border border-slate-200 bg-white p-10 text-center space-y-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Printer, { className: "w-8 h-8 text-slate-400 mx-auto" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-base font-bold text-slate-900",
						children: "Ready to check your print job"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-slate-500 max-w-md mx-auto",
						children: "Your unique Order ID is generated immediately after uploading documents in the Print Studio."
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "space-y-6",
				children: orders.map((order) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("article", {
					className: "rounded-2xl border border-slate-200 bg-white p-6 space-y-6",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-xs text-slate-500",
									children: "Order Reference"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
									className: "text-xl font-mono font-bold text-slate-900 tabular-nums",
									children: order.id
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "mt-1 text-xs text-slate-600",
									children: [
										order.branchName,
										" · ",
										new Date(order.createdAt).toLocaleString()
									]
								})
							] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex items-center gap-3",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => runSearch(order.id),
									className: "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: "w-3.5 h-3.5" }), "Refresh"]
								})
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-1 md:grid-cols-3 gap-4 text-sm",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-xl bg-slate-50 border border-slate-200 p-4",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-xs text-slate-500",
										children: "Current Status"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
										className: "mt-1 font-semibold text-slate-900 flex items-center gap-1.5",
										children: [order.printStatus === "COMPLETED" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "w-4 h-4 text-emerald-600 shrink-0" }) : order.printStatus === "FAILED" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldAlert, { className: "w-4 h-4 text-red-600 shrink-0" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clock, { className: "w-4 h-4 text-blue-600 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: getStatusLabel(order) })]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-xl bg-slate-50 border border-slate-200 p-4",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-xs text-slate-500",
										children: "Payment Verification"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
										className: "mt-1 font-semibold text-slate-900 flex items-center gap-1.5",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { className: `w-4 h-4 shrink-0 ${order.paymentStatus === "VERIFIED" ? "text-emerald-600" : "text-amber-600"}` }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: order.paymentStatus === "VERIFIED" ? `Verified (UTR ${order.payment.verifiedBankUtr})` : order.paymentStatus === "SUBMITTED_PENDING_VERIFICATION" ? `Pending Bank Check (UTR ${order.payment.customerSubmittedUtr})` : "Not Yet Paid" })]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-xl bg-slate-50 border border-slate-200 p-4 tabular-nums",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-xs text-slate-500",
										children: "Frozen Quoted Total"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "mt-1 font-mono text-lg font-bold text-slate-900",
										children: formatINR(order.totalAmount)
									})]
								})
							]
						}),
						(order.paymentStatus === "AWAITING_PAYMENT" || order.paymentStatus === "SUBMITTED_PENDING_VERIFICATION") && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-xl border border-blue-200 bg-blue-50/40 p-4 flex flex-col sm:flex-row items-center justify-between gap-4",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-2 flex-1 w-full",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "text-xs font-semibold text-slate-900",
									children: ["UPI VPA: ", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-mono",
										children: order.payment.upiVpa
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-col sm:flex-row gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "text",
										value: utrValue,
										onChange: (e) => setUtrValue(e.target.value),
										placeholder: "Enter UPI UTR / Transaction Reference",
										className: "flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										onClick: () => handleSubmitUtr(order.id),
										className: "rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap",
										children: "Submit UTR"
									})]
								})]
							}), upiQr && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
								src: upiQr,
								alt: "UPI Payment QR",
								className: "w-28 h-28 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "overflow-x-auto",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
								className: "w-full text-left text-xs border-collapse tabular-nums",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
									className: "border-b border-slate-200 text-slate-500",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
											className: "py-2 pr-3 font-semibold",
											children: "Document"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
											className: "py-2 px-3 font-semibold",
											children: "Settings"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
											className: "py-2 px-3 font-semibold",
											children: "Printer Routing"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
											className: "py-2 pl-3 text-right font-semibold",
											children: "Quoted"
										})
									]
								}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
									className: "divide-y divide-slate-100 text-slate-800",
									children: order.documents.map((doc) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "py-2.5 pr-3 font-medium",
											children: [doc.originalName, doc.fileDeletedAt && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "block text-[11px] text-slate-400",
												children: "File purged per privacy retention policy"
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "py-2.5 px-3 text-slate-600",
											children: [
												doc.settings.paperSize,
												" · ",
												doc.settings.colorMode.toUpperCase(),
												" ·",
												" ",
												doc.settings.sides,
												" · ",
												doc.settings.copies,
												"× ·",
												" ",
												Math.max(1, Math.ceil(doc.selectedPagesCount / (doc.settings.pagesPerSheet || 1))) * doc.settings.copies,
												" ",
												"page(s)"
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-2.5 px-3 text-slate-600",
											children: doc.routedPrinterName
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "py-2.5 pl-3 text-right font-mono font-semibold",
											children: formatINR(doc.quotedLineTotal)
										})
									] }, doc.id))
								})]
							})
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-col sm:flex-row items-start justify-between gap-6 border-t border-slate-200 pt-4",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex-1 space-y-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
									className: "text-xs font-bold text-slate-900",
									children: "Order Audit Timeline"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
									className: "space-y-1.5 text-xs text-slate-600",
									children: order.auditLog.map((entry, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
										className: "flex flex-wrap gap-x-2",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "font-mono text-slate-400 tabular-nums",
												children: new Date(entry.timestamp).toLocaleTimeString()
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "font-semibold text-slate-800",
												children: [entry.actor, ":"]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: entry.note })
										]
									}, idx))
								})]
							}), pickupQr && orders[0]?.id === order.id && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-center shrink-0",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
									src: pickupQr,
									alt: `Counter pickup pass for ${order.id}`,
									className: "w-28 h-28 rounded-lg border border-slate-200 p-1 bg-white mx-auto"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "mt-1 text-[11px] font-mono text-slate-500",
									children: "Counter Pickup QR"
								})]
							})]
						})
					]
				}, order.id))
			})
		]
	});
};
export { OrderTrackingView };
