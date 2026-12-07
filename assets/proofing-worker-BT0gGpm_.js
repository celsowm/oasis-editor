(function() {
	const e = /^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*$/;
	function t(t) {
		const n = t.trim().replace(/_/g, "-");
		if (!n || !e.test(n)) return null;
		const r = n.split("-");
		let a = !1;
		return r.map((e, t) => 0 === t ? ("x" === e.toLowerCase() && (a = !0), e.toLowerCase()) : a ? e.toLowerCase() : 1 === e.length ? (a = !0, e.toLowerCase()) : function(e, t) {
			return 0 === t ? e.toLowerCase() : /^[A-Za-z]{4}$/.test(e) ? e[0].toUpperCase() + e.slice(1).toLowerCase() : /^([A-Za-z]{2}|\d{3})$/.test(e) ? e.toUpperCase() : e.toLowerCase();
		}(e, t)).join("-");
	}
	function n(e, t) {
		return {
			ok: !1,
			error: {
				code: e,
				message: t
			}
		};
	}
	function r(e) {
		return {
			ok: !0,
			value: e
		};
	}
	function a(e) {
		return "object" == typeof e && null !== e && !Array.isArray(e);
	}
	function o(e) {
		return e >= 55296 && e <= 56319;
	}
	function i(e) {
		return e >= 56320 && e <= 57343;
	}
	function s(e, t) {
		return !(t <= 0 || t >= e.length) && o(e.charCodeAt(t - 1)) && i(e.charCodeAt(t));
	}
	function u(e) {
		let t = 0;
		for (let n = 0; n < e.length; n += 1) {
			const r = e.charCodeAt(n);
			o(r) ? i(e.charCodeAt(n + 1)) ? (t += 4, n += 1) : t += 3 : i(r) ? t += 3 : t += r < 128 ? 1 : r < 2048 ? 2 : 3;
		}
		return t;
	}
	function l(e, t, a) {
		const o = e[t];
		return void 0 === o ? r(a) : "boolean" != typeof o ? n("invalid_request", `${t} must be a boolean`) : r(o);
	}
	function c(e, t) {
		const a = e[t];
		return void 0 === a ? r(void 0) : "boolean" != typeof a ? n("invalid_request", `${t} must be a boolean`) : r(a);
	}
	function d(e, a) {
		if (!e) return a ? r("") : n("invalid_language", "a checked span needs a language tag");
		const o = t(e);
		return o ? o !== e ? n("invalid_language", `language tag ${e} must be canonicalized to ${o}`) : r(o) : n("invalid_language", `malformed language tag: ${e}`);
	}
	function f(e) {
		if (!a(e)) return n("invalid_request", "check request must be an object");
		if ("string" != typeof e.text) return n("invalid_request", "text must be a string");
		const t = e.text;
		if (function(e) {
			for (let t = 0; t < e.length; t += 1) {
				const n = e.charCodeAt(t);
				if (o(n)) {
					if (t + 1 >= e.length) return !0;
					if (!i(e.charCodeAt(t + 1))) return !0;
					t += 1;
				} else if (i(n)) return !0;
			}
			return !1;
		}(t)) return n("invalid_text", "text contains an unpaired UTF-16 surrogate");
		if (u(t) > 1e5) return n("paragraph_too_large", `paragraph is ${u(t)} UTF-8 bytes; cap is 100000`);
		const f = l(e, "spelling", !0);
		if (!f.ok) return f;
		const g = l(e, "grammar", !1);
		if (!g.ok) return g;
		if (!f.value && !g.value) return n("invalid_request", "spelling and grammar are both disabled; refusing a meaningless all-clear");
		const p = c(e, "suggestions");
		if (!p.ok) return p;
		const y = c(e, "listItem");
		if (!y.ok) return y;
		let m;
		if (void 0 !== e.dictionaryGeneration) {
			if (!function(e) {
				return "number" == typeof e && Number.isInteger(e) && e >= 0;
			}(e.dictionaryGeneration)) return n("invalid_request", "dictionaryGeneration must be a non-negative integer");
			m = e.dictionaryGeneration;
		}
		const v = function(e) {
			if (void 0 === e) return r(void 0);
			if (!a(e)) return n("invalid_request", "options must be an object");
			const t = {};
			for (const n of [
				"ignoreUppercase",
				"ignoreNumbers",
				"ignoreInternet"
			]) {
				const r = c(e, n);
				if (!r.ok) return r;
				void 0 !== r.value && (t[n] = r.value);
			}
			return r(t);
		}(e.options);
		if (!v.ok) return v;
		const w = e.spans ?? [];
		if (!Array.isArray(w)) return n("invalid_spans", "spans must be an array");
		const h = [];
		for (let r = 0; r < w.length; r += 1) {
			const e = w[r];
			if (!a(e)) return n("invalid_spans", `span ${r} must be an object`);
			const { start: o, end: i } = e;
			if (!Number.isInteger(o) || !Number.isInteger(i)) return n("invalid_spans", `span ${r} needs integer offsets`);
			if ("number" != typeof o || "number" != typeof i) return n("invalid_spans", `span ${r} needs numeric offsets`);
			if (o < 0 || i > t.length || o >= i) return n("invalid_spans", `span ${r} is empty, reversed or out of bounds: ${o}..${i}`);
			if (s(t, o) || s(t, i)) return n("invalid_spans", `span ${r} splits a surrogate pair: ${o}..${i}`);
			if ("string" != typeof e.language) return n("invalid_spans", `span ${r} needs a string language`);
			const u = e.skip ?? !1;
			if ("boolean" != typeof u) return n("invalid_spans", `span ${r} skip must be a boolean`);
			const l = d(e.language, u);
			if (!l.ok) return l;
			h.push({
				start: o,
				end: i,
				language: l.value,
				skip: u
			});
		}
		if (0 === t.length) {
			if (h.length > 0) return n("invalid_spans", "empty text must not carry spans");
		} else {
			if (0 === h.length) return n("invalid_spans", "non-empty text requires a contiguous span partition covering 100%");
			let e = 0;
			for (let t = 0; t < h.length; t += 1) {
				const r = h[t];
				if (r.start !== e) return n("invalid_spans", `span ${t} starts at ${r.start} but the partition expects ${e}`);
				e = r.end;
			}
			if (e !== t.length) return n("invalid_spans", `partition covers 0..${e} but text is 0..${t.length}`);
		}
		return r({
			text: t,
			spans: h,
			spelling: f.value,
			grammar: g.value,
			...void 0 === p.value ? {} : { suggestions: p.value },
			...void 0 === y.value ? {} : { listItem: y.value },
			...void 0 === m ? {} : { dictionaryGeneration: m },
			...void 0 === v.value ? {} : { options: v.value }
		});
	}
	function g(e) {
		return function(e) {
			return "object" == typeof e && null !== e && !Array.isArray(e);
		}(e) && "number" == typeof e.id && Number.isInteger(e.id) && e.id > 0 && "string" == typeof e.type;
	}
	function p(e, t, n) {
		return {
			id: e,
			type: "failure",
			error: {
				code: t,
				message: n
			}
		};
	}
	function y(e, t) {
		return {
			id: e,
			type: "response",
			payload: t
		};
	}
	function m(e) {
		return e instanceof ArrayBuffer || "[object ArrayBuffer]" === Object.prototype.toString.call(e);
	}
	function v(e) {
		return "string" == typeof e && e.trim().length > 0;
	}
	function w(e, n) {
		if (!g(n)) return null;
		const { id: r } = n;
		try {
			switch (n.type) {
				case "check": {
					const t = f(n.request);
					return t.ok ? y(r, e.check_paragraph(JSON.stringify(t.value))) : p(r, t.error.code, t.error.message);
				}
				case "suggest": {
					const a = n.request;
					if (!a || !v(a.word)) return p(r, "invalid_word", "empty word");
					const o = t(a.language ?? "");
					if (!o) return p(r, "invalid_language", "suggest needs a canonical language");
					const i = {
						word: a.word.trim(),
						language: o,
						...void 0 === a.max ? {} : { max: a.max }
					};
					return y(r, e.suggest(JSON.stringify(i)));
				}
				case "dictionary-status": {
					const a = t(n.locale);
					return a ? y(r, e.dictionary_status(JSON.stringify({ locale: a }))) : p(r, "invalid_language", `${n.locale} is not a valid locale tag`);
				}
				case "load-dictionary": {
					const a = t(n.locale);
					return a ? m(n.aff) && m(n.dic) ? 0 === n.aff.byteLength || 0 === n.dic.byteLength ? p(r, "invalid_dictionary", "dictionary payloads must not be empty") : y(r, e.load_dictionary(a, new Uint8Array(n.aff), new Uint8Array(n.dic))) : p(r, "invalid_dictionary", "dictionary payloads must be ArrayBuffers") : p(r, "invalid_language", `${n.locale} is not a valid locale tag`);
				}
				case "add-word":
				case "remove-word":
				case "ignore-word":
					if (!v(n.word)) return p(r, "invalid_word", "empty word");
					return y(r, ("add-word" === n.type ? e.add_word : "remove-word" === n.type ? e.remove_word : e.ignore_word).call(e, n.word.trim()));
				case "reset-session": return y(r, e.reset_session());
				case "boot":
				case "dispose": return p(r, "invalid_request", `${n.type} is owned by the worker entry point`);
				default: return p(r, "invalid_request", "unknown worker message type");
			}
		} catch (a) {
			return function(e, t) {
				return p(e, "worker_crashed", t instanceof Error ? t.message : String(t));
			}(r, a);
		}
	}
	const h = globalThis;
	let b = null, _ = null;
	function $(e, t) {
		let n;
		try {
			n = new URL(e, h.location.href);
		} catch {
			throw new Error(`${t} is not a valid URL: ${e}`);
		}
		if ("http:" !== n.protocol && "https:" !== n.protocol) throw new Error(`${t} must use http(s): ${n.href}`);
		return n.href;
	}
	async function k(e) {
		if (b) return b;
		if (_) return _;
		_ = (async () => {
			if (!e || "object" != typeof e) throw new Error("boot needs a config object");
			const t = $(e.wasmModuleUrl, "wasmModuleUrl"), n = await async function(e) {
				const t = await fetch(e, { cache: "force-cache" });
				if (!t.ok) throw new Error(`GET ${e} -> HTTP ${t.status}`);
				const n = new Uint8Array(await t.arrayBuffer());
				if (0 === n.byteLength) throw new Error(`${e} is empty`);
				return n;
			}($(e.wasmBinaryUrl, "wasmBinaryUrl")), r = await import(t);
			if ("function" != typeof r.default) throw new Error(`${t} has no wasm-bindgen default init export`);
			if (!(await r.default({ module_or_path: n.buffer })).memory) throw new Error("wasm-bindgen init returned no memory");
			return r.init_panic_hook?.(), b = r, r;
		})();
		try {
			return await _;
		} catch (t) {
			throw _ = null, t;
		}
	}
	h.addEventListener("message", (e) => {
		(async function(e) {
			if (!g(e)) return null;
			const { id: t } = e;
			if ("dispose" === e.type) return b = null, h.postMessage(y(t, JSON.stringify({
				ok: !0,
				protocol: 1
			}))), h.close(), null;
			if ("boot" === e.type) try {
				return y(t, (await k(e.config)).engine_info());
			} catch (n) {
				return p(t, "worker_crashed", n instanceof Error ? n.message : String(n));
			}
			return b ? w(b, e) : p(t, "invalid_request", "worker is not booted; send boot before any engine call");
		})(e.data).then((e) => {
			e && h.postMessage(e);
		});
	});
})();
