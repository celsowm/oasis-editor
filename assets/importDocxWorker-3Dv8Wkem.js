(function() {
	var e = Object.create, t = Object.defineProperty, n = Object.getOwnPropertyDescriptor, r = Object.getOwnPropertyNames, o = Object.getPrototypeOf, i = Object.prototype.hasOwnProperty, a = (e, t) => () => (t || (e((t = { exports: {} }).exports, t), e = null), t.exports), s = (a, s, l) => (l = null != a ? e(o(a)) : {}, ((e, o, a, s) => {
		if (o && "object" == typeof o || "function" == typeof o) for (var l, c = r(o), u = 0, d = c.length; u < d; u++) l = c[u], i.call(e, l) || l === a || t(e, l, {
			get: ((e) => o[e]).bind(null, l),
			enumerable: !(s = n(o, l)) || s.enumerable
		});
		return e;
	})(!s && a && a.__esModule && i.call(a, "default") ? l : t(l, "default", {
		value: a,
		enumerable: !0
	}), a)), l = a((e, t) => {
		/*!
		
		JSZip v3.10.2 - A JavaScript class for generating and reading zip files
		<http://stuartk.com/jszip>
		
		(c) 2009-2016 Stuart Knightley <stuart [at] stuartk.com>
		Dual licenced under the MIT license or GPLv3. See https://raw.github.com/Stuk/jszip/main/LICENSE.markdown.
		
		JSZip uses the library pako released under the MIT license :
		https://github.com/nodeca/pako/blob/main/LICENSE
		*/
		(function(n) {
			"object" == typeof e && void 0 !== t ? t.exports = n() : "function" == typeof define && define.amd ? define([], n) : ("undefined" != typeof window ? window : "undefined" != typeof global ? global : "undefined" != typeof self ? self : this).JSZip = n();
		})(function() {
			return function e(t, n, r) {
				function o(a, s) {
					if (!n[a]) {
						if (!t[a]) {
							var l = "function" == typeof require && require;
							if (!s && l) return l(a, !0);
							if (i) return i(a, !0);
							var c = /* @__PURE__ */ new Error("Cannot find module '" + a + "'");
							throw c.code = "MODULE_NOT_FOUND", c;
						}
						var u = n[a] = { exports: {} };
						t[a][0].call(u.exports, function(e) {
							return o(t[a][1][e] || e);
						}, u, u.exports, e, t, n, r);
					}
					return n[a].exports;
				}
				for (var i = "function" == typeof require && require, a = 0; a < r.length; a++) o(r[a]);
				return o;
			}({
				1: [function(e, t, n) {
					"use strict";
					var r = e("./utils"), o = e("./support"), i = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
					n.encode = function(e) {
						for (var t, n, o, a, s, l, c, u = [], d = 0, p = e.length, f = p, h = "string" !== r.getTypeOf(e); d < e.length;) f = p - d, o = h ? (t = e[d++], n = d < p ? e[d++] : 0, d < p ? e[d++] : 0) : (t = e.charCodeAt(d++), n = d < p ? e.charCodeAt(d++) : 0, d < p ? e.charCodeAt(d++) : 0), a = t >> 2, s = (3 & t) << 4 | n >> 4, l = 1 < f ? (15 & n) << 2 | o >> 6 : 64, c = 2 < f ? 63 & o : 64, u.push(i.charAt(a) + i.charAt(s) + i.charAt(l) + i.charAt(c));
						return u.join("");
					}, n.decode = function(e) {
						var t, n, r, a, s, l, c = 0, u = 0;
						if (e.substr(0, 5) === "data:") throw new Error("Invalid base64 input, it looks like a data url.");
						var p, f = 3 * (e = e.replace(/[^A-Za-z0-9+/=]/g, "")).length / 4;
						if (e.charAt(e.length - 1) === i.charAt(64) && f--, e.charAt(e.length - 2) === i.charAt(64) && f--, f % 1 != 0) throw new Error("Invalid base64 input, bad content length.");
						for (p = o.uint8array ? new Uint8Array(0 | f) : new Array(0 | f); c < e.length;) t = i.indexOf(e.charAt(c++)) << 2 | (a = i.indexOf(e.charAt(c++))) >> 4, n = (15 & a) << 4 | (s = i.indexOf(e.charAt(c++))) >> 2, r = (3 & s) << 6 | (l = i.indexOf(e.charAt(c++))), p[u++] = t, 64 !== s && (p[u++] = n), 64 !== l && (p[u++] = r);
						return p;
					};
				}, {
					"./support": 30,
					"./utils": 32
				}],
				2: [function(e, t, n) {
					"use strict";
					var r = e("./external"), o = e("./stream/DataWorker"), i = e("./stream/Crc32Probe"), a = e("./stream/DataLengthProbe");
					function s(e, t, n, r, o) {
						this.compressedSize = e, this.uncompressedSize = t, this.crc32 = n, this.compression = r, this.compressedContent = o;
					}
					s.prototype = {
						getContentWorker: function() {
							var e = new o(r.Promise.resolve(this.compressedContent)).pipe(this.compression.uncompressWorker()).pipe(new a("data_length")), t = this;
							return e.on("end", function() {
								if (this.streamInfo.data_length !== t.uncompressedSize) throw new Error("Bug : uncompressed data size mismatch");
							}), e;
						},
						getCompressedWorker: function() {
							return new o(r.Promise.resolve(this.compressedContent)).withStreamInfo("compressedSize", this.compressedSize).withStreamInfo("uncompressedSize", this.uncompressedSize).withStreamInfo("crc32", this.crc32).withStreamInfo("compression", this.compression);
						}
					}, s.createWorkerFrom = function(e, t, n) {
						return e.pipe(new i()).pipe(new a("uncompressedSize")).pipe(t.compressWorker(n)).pipe(new a("compressedSize")).withStreamInfo("compression", t);
					}, t.exports = s;
				}, {
					"./external": 6,
					"./stream/Crc32Probe": 25,
					"./stream/DataLengthProbe": 26,
					"./stream/DataWorker": 27
				}],
				3: [function(e, t, n) {
					"use strict";
					var r = e("./stream/GenericWorker");
					n.STORE = {
						magic: "\0\0",
						compressWorker: function() {
							return new r("STORE compression");
						},
						uncompressWorker: function() {
							return new r("STORE decompression");
						}
					}, n.DEFLATE = e("./flate");
				}, {
					"./flate": 7,
					"./stream/GenericWorker": 28
				}],
				4: [function(e, t, n) {
					"use strict";
					var r = e("./utils"), o = function() {
						for (var e, t = [], n = 0; n < 256; n++) {
							e = n;
							for (var r = 0; r < 8; r++) e = 1 & e ? 3988292384 ^ e >>> 1 : e >>> 1;
							t[n] = e;
						}
						return t;
					}();
					t.exports = function(e, t) {
						return void 0 !== e && e.length ? "string" !== r.getTypeOf(e) ? function(e, t, n) {
							var r = o, i = 0 + n;
							e ^= -1;
							for (var a = 0; a < i; a++) e = e >>> 8 ^ r[255 & (e ^ t[a])];
							return -1 ^ e;
						}(0 | t, e, e.length) : function(e, t, n) {
							var r = o, i = 0 + n;
							e ^= -1;
							for (var a = 0; a < i; a++) e = e >>> 8 ^ r[255 & (e ^ t.charCodeAt(a))];
							return -1 ^ e;
						}(0 | t, e, e.length) : 0;
					};
				}, { "./utils": 32 }],
				5: [function(e, t, n) {
					"use strict";
					n.base64 = !1, n.binary = !1, n.dir = !1, n.createFolders = !0, n.date = null, n.compression = null, n.compressionOptions = null, n.comment = null, n.unixPermissions = null, n.dosPermissions = null;
				}, {}],
				6: [function(e, t, n) {
					"use strict";
					t.exports = { Promise: "undefined" != typeof Promise ? Promise : e("lie") };
				}, { lie: 37 }],
				7: [function(e, t, n) {
					"use strict";
					var r = "undefined" != typeof Uint8Array && "undefined" != typeof Uint16Array && "undefined" != typeof Uint32Array, o = e("pako"), i = e("./utils"), a = e("./stream/GenericWorker"), s = r ? "uint8array" : "array";
					function l(e, t) {
						a.call(this, "FlateWorker/" + e), this._pako = null, this._pakoAction = e, this._pakoOptions = t, this.meta = {};
					}
					n.magic = "\b\0", i.inherits(l, a), l.prototype.processChunk = function(e) {
						this.meta = e.meta, null === this._pako && this._createPako(), this._pako.push(i.transformTo(s, e.data), !1);
					}, l.prototype.flush = function() {
						a.prototype.flush.call(this), null === this._pako && this._createPako(), this._pako.push([], !0);
					}, l.prototype.cleanUp = function() {
						a.prototype.cleanUp.call(this), this._pako = null;
					}, l.prototype._createPako = function() {
						this._pako = new o[this._pakoAction]({
							raw: !0,
							level: this._pakoOptions.level || -1
						});
						var e = this;
						this._pako.onData = function(t) {
							e.push({
								data: t,
								meta: e.meta
							});
						};
					}, n.compressWorker = function(e) {
						return new l("Deflate", e);
					}, n.uncompressWorker = function() {
						return new l("Inflate", {});
					};
				}, {
					"./stream/GenericWorker": 28,
					"./utils": 32,
					pako: 38
				}],
				8: [function(e, t, n) {
					"use strict";
					function r(e, t) {
						var n, r = "";
						for (n = 0; n < t; n++) r += String.fromCharCode(255 & e), e >>>= 8;
						return r;
					}
					function o(e, t, n, o, a, u) {
						var d, p, f = e.file, h = e.compression, m = u !== s.utf8encode, g = i.transformTo("string", u(f.name)), w = i.transformTo("string", s.utf8encode(f.name)), b = f.comment, v = i.transformTo("string", u(b)), y = i.transformTo("string", s.utf8encode(b)), x = w.length !== f.name.length, k = y.length !== b.length, S = "", N = "", E = "", I = f.dir, T = f.date, C = {
							crc32: 0,
							compressedSize: 0,
							uncompressedSize: 0
						};
						t && !n || (C.crc32 = e.crc32, C.compressedSize = e.compressedSize, C.uncompressedSize = e.uncompressedSize);
						var $ = 0;
						t && ($ |= 8), m || !x && !k || ($ |= 2048);
						var A = 0, _ = 0;
						I && (A |= 16), "UNIX" === a ? (_ = 798, A |= function(e, t) {
							var n = e;
							return e || (n = t ? 16893 : 33204), (65535 & n) << 16;
						}(f.unixPermissions, I)) : (_ = 20, A |= function(e) {
							return 63 & (e || 0);
						}(f.dosPermissions)), d = T.getUTCHours(), d <<= 6, d |= T.getUTCMinutes(), d <<= 5, d |= T.getUTCSeconds() / 2, p = T.getUTCFullYear() - 1980, p <<= 4, p |= T.getUTCMonth() + 1, p <<= 5, p |= T.getUTCDate(), x && (N = r(1, 1) + r(l(g), 4) + w, S += "up" + r(N.length, 2) + N), k && (E = r(1, 1) + r(l(v), 4) + y, S += "uc" + r(E.length, 2) + E);
						var P = "";
						return P += "\n\0", P += r($, 2), P += h.magic, P += r(d, 2), P += r(p, 2), P += r(C.crc32, 4), P += r(C.compressedSize, 4), P += r(C.uncompressedSize, 4), P += r(g.length, 2), P += r(S.length, 2), {
							fileRecord: c.LOCAL_FILE_HEADER + P + g + S,
							dirRecord: c.CENTRAL_FILE_HEADER + r(_, 2) + P + r(v.length, 2) + "\0\0\0\0" + r(A, 4) + r(o, 4) + g + S + v
						};
					}
					var i = e("../utils"), a = e("../stream/GenericWorker"), s = e("../utf8"), l = e("../crc32"), c = e("../signature");
					function u(e, t, n, r) {
						a.call(this, "ZipFileWorker"), this.bytesWritten = 0, this.zipComment = t, this.zipPlatform = n, this.encodeFileName = r, this.streamFiles = e, this.accumulate = !1, this.contentBuffer = [], this.dirRecords = [], this.currentSourceOffset = 0, this.entriesCount = 0, this.currentFile = null, this._sources = [];
					}
					i.inherits(u, a), u.prototype.push = function(e) {
						var t = e.meta.percent || 0, n = this.entriesCount, r = this._sources.length;
						this.accumulate ? this.contentBuffer.push(e) : (this.bytesWritten += e.data.length, a.prototype.push.call(this, {
							data: e.data,
							meta: {
								currentFile: this.currentFile,
								percent: n ? (t + 100 * (n - r - 1)) / n : 100
							}
						}));
					}, u.prototype.openedSource = function(e) {
						this.currentSourceOffset = this.bytesWritten, this.currentFile = e.file.name;
						var t = this.streamFiles && !e.file.dir;
						if (t) {
							var n = o(e, t, !1, this.currentSourceOffset, this.zipPlatform, this.encodeFileName);
							this.push({
								data: n.fileRecord,
								meta: { percent: 0 }
							});
						} else this.accumulate = !0;
					}, u.prototype.closedSource = function(e) {
						this.accumulate = !1;
						var t = this.streamFiles && !e.file.dir, n = o(e, t, !0, this.currentSourceOffset, this.zipPlatform, this.encodeFileName);
						if (this.dirRecords.push(n.dirRecord), t) this.push({
							data: function(e) {
								return c.DATA_DESCRIPTOR + r(e.crc32, 4) + r(e.compressedSize, 4) + r(e.uncompressedSize, 4);
							}(e),
							meta: { percent: 100 }
						});
						else for (this.push({
							data: n.fileRecord,
							meta: { percent: 0 }
						}); this.contentBuffer.length;) this.push(this.contentBuffer.shift());
						this.currentFile = null;
					}, u.prototype.flush = function() {
						for (var e = this.bytesWritten, t = 0; t < this.dirRecords.length; t++) this.push({
							data: this.dirRecords[t],
							meta: { percent: 100 }
						});
						var n = this.bytesWritten - e, o = function(e, t, n, o, a) {
							var s = i.transformTo("string", a(o));
							return c.CENTRAL_DIRECTORY_END + "\0\0\0\0" + r(e, 2) + r(e, 2) + r(t, 4) + r(n, 4) + r(s.length, 2) + s;
						}(this.dirRecords.length, n, e, this.zipComment, this.encodeFileName);
						this.push({
							data: o,
							meta: { percent: 100 }
						});
					}, u.prototype.prepareNextSource = function() {
						this.previous = this._sources.shift(), this.openedSource(this.previous.streamInfo), this.isPaused ? this.previous.pause() : this.previous.resume();
					}, u.prototype.registerPrevious = function(e) {
						this._sources.push(e);
						var t = this;
						return e.on("data", function(e) {
							t.processChunk(e);
						}), e.on("end", function() {
							t.closedSource(t.previous.streamInfo), t._sources.length ? t.prepareNextSource() : t.end();
						}), e.on("error", function(e) {
							t.error(e);
						}), this;
					}, u.prototype.resume = function() {
						return !!a.prototype.resume.call(this) && (!this.previous && this._sources.length ? (this.prepareNextSource(), !0) : this.previous || this._sources.length || this.generatedError ? void 0 : (this.end(), !0));
					}, u.prototype.error = function(e) {
						var t = this._sources;
						if (!a.prototype.error.call(this, e)) return !1;
						for (var n = 0; n < t.length; n++) try {
							t[n].error(e);
						} catch (e) {}
						return !0;
					}, u.prototype.lock = function() {
						a.prototype.lock.call(this);
						for (var e = this._sources, t = 0; t < e.length; t++) e[t].lock();
					}, t.exports = u;
				}, {
					"../crc32": 4,
					"../signature": 23,
					"../stream/GenericWorker": 28,
					"../utf8": 31,
					"../utils": 32
				}],
				9: [function(e, t, n) {
					"use strict";
					var r = e("../compressions"), o = e("./ZipFileWorker");
					n.generateWorker = function(e, t, n) {
						var i = new o(t.streamFiles, n, t.platform, t.encodeFileName), a = 0;
						try {
							e.forEach(function(e, n) {
								a++;
								var o = function(e, t) {
									var n = e || t, o = r[n];
									if (!o) throw new Error(n + " is not a valid compression method !");
									return o;
								}(n.options.compression, t.compression), s = n.options.compressionOptions || t.compressionOptions || {}, l = n.dir, c = n.date;
								n._compressWorker(o, s).withStreamInfo("file", {
									name: e,
									dir: l,
									date: c,
									comment: n.comment || "",
									unixPermissions: n.unixPermissions,
									dosPermissions: n.dosPermissions
								}).pipe(i);
							}), i.entriesCount = a;
						} catch (e) {
							i.error(e);
						}
						return i;
					};
				}, {
					"../compressions": 3,
					"./ZipFileWorker": 8
				}],
				10: [function(e, t, n) {
					"use strict";
					function r() {
						if (!(this instanceof r)) return new r();
						if (arguments.length) throw new Error("The constructor with parameters has been removed in JSZip 3.0, please check the upgrade guide.");
						this.files = Object.create(null), this.comment = null, this.root = "", this.clone = function() {
							var e = new r();
							for (var t in this) "function" != typeof this[t] && (e[t] = this[t]);
							return e;
						};
					}
					(r.prototype = e("./object")).loadAsync = e("./load"), r.support = e("./support"), r.defaults = e("./defaults"), r.version = "3.10.2", r.loadAsync = function(e, t) {
						return new r().loadAsync(e, t);
					}, r.external = e("./external"), t.exports = r;
				}, {
					"./defaults": 5,
					"./external": 6,
					"./load": 11,
					"./object": 15,
					"./support": 30
				}],
				11: [function(e, t, n) {
					"use strict";
					var r = e("./utils"), o = e("./external"), i = e("./utf8"), a = e("./zipEntries"), s = e("./stream/Crc32Probe"), l = e("./nodejsUtils");
					function c(e) {
						return new o.Promise(function(t, n) {
							var r = e.decompressed.getContentWorker().pipe(new s());
							r.on("error", function(e) {
								n(e);
							}).on("end", function() {
								r.streamInfo.crc32 !== e.decompressed.crc32 ? n(/* @__PURE__ */ new Error("Corrupted zip : CRC32 mismatch")) : t();
							}).resume();
						});
					}
					t.exports = function(e, t) {
						var n = this;
						return t = r.extend(t || {}, {
							base64: !1,
							checkCRC32: !1,
							optimizedBinaryString: !1,
							createFolders: !1,
							decodeFileName: i.utf8decode
						}), l.isNode && l.isStream(e) ? o.Promise.reject(/* @__PURE__ */ new Error("JSZip can't accept a stream when loading a zip file.")) : r.prepareContent("the loaded zip file", e, !0, t.optimizedBinaryString, t.base64).then(function(e) {
							var n = new a(t);
							return n.load(e), n;
						}).then(function(e) {
							var n = [o.Promise.resolve(e)], r = e.files;
							if (t.checkCRC32) for (var i = 0; i < r.length; i++) n.push(c(r[i]));
							return o.Promise.all(n);
						}).then(function(e) {
							for (var o = e.shift(), i = o.files, a = 0; a < i.length; a++) {
								var s = i[a], l = s.fileNameStr, c = r.resolve(s.fileNameStr);
								n.file(c, s.decompressed, {
									binary: !0,
									optimizedBinaryString: !0,
									date: s.date,
									dir: s.dir,
									comment: s.fileCommentStr.length ? s.fileCommentStr : null,
									unixPermissions: s.unixPermissions,
									dosPermissions: s.dosPermissions,
									createFolders: t.createFolders
								}), s.dir || (n.file(c).unsafeOriginalName = l);
							}
							return o.zipComment.length && (n.comment = o.zipComment), n;
						});
					};
				}, {
					"./external": 6,
					"./nodejsUtils": 14,
					"./stream/Crc32Probe": 25,
					"./utf8": 31,
					"./utils": 32,
					"./zipEntries": 33
				}],
				12: [function(e, t, n) {
					"use strict";
					var r = e("../utils"), o = e("../stream/GenericWorker");
					function i(e, t) {
						o.call(this, "Nodejs stream input adapter for " + e), this._upstreamEnded = !1, this._bindStream(t);
					}
					r.inherits(i, o), i.prototype._bindStream = function(e) {
						var t = this;
						(this._stream = e).pause(), e.on("data", function(e) {
							t.push({
								data: e,
								meta: { percent: 0 }
							});
						}).on("error", function(e) {
							t.isPaused ? this.generatedError = e : t.error(e);
						}).on("end", function() {
							t.isPaused ? t._upstreamEnded = !0 : t.end();
						});
					}, i.prototype.pause = function() {
						return !!o.prototype.pause.call(this) && (this._stream.pause(), !0);
					}, i.prototype.resume = function() {
						return !!o.prototype.resume.call(this) && (this._upstreamEnded ? this.end() : this._stream.resume(), !0);
					}, t.exports = i;
				}, {
					"../stream/GenericWorker": 28,
					"../utils": 32
				}],
				13: [function(e, t, n) {
					"use strict";
					var r = e("readable-stream").Readable;
					function o(e, t, n) {
						r.call(this, t), this._helper = e;
						var o = this;
						e.on("data", function(e, t) {
							o.push(e) || o._helper.pause(), n && n(t);
						}).on("error", function(e) {
							o.emit("error", e);
						}).on("end", function() {
							o.push(null);
						});
					}
					e("../utils").inherits(o, r), o.prototype._read = function() {
						this._helper.resume();
					}, t.exports = o;
				}, {
					"../utils": 32,
					"readable-stream": 16
				}],
				14: [function(e, t, n) {
					"use strict";
					t.exports = {
						isNode: "undefined" != typeof Buffer,
						newBufferFrom: function(e, t) {
							if (Buffer.from && Buffer.from !== Uint8Array.from) return Buffer.from(e, t);
							if ("number" == typeof e) throw new Error("The \"data\" argument must not be a number");
							return new Buffer(e, t);
						},
						allocBuffer: function(e) {
							if (Buffer.alloc) return Buffer.alloc(e);
							var t = new Buffer(e);
							return t.fill(0), t;
						},
						isBuffer: function(e) {
							return Buffer.isBuffer(e);
						},
						isStream: function(e) {
							return e && "function" == typeof e.on && "function" == typeof e.pause && "function" == typeof e.resume;
						}
					};
				}, {}],
				15: [function(e, t, n) {
					"use strict";
					function r(e, t, n) {
						var r, o = i.getTypeOf(t), s = i.extend(n || {}, l);
						s.date = s.date || /* @__PURE__ */ new Date(), null !== s.compression && (s.compression = s.compression.toUpperCase()), "string" == typeof s.unixPermissions && (s.unixPermissions = parseInt(s.unixPermissions, 8)), s.unixPermissions && 16384 & s.unixPermissions && (s.dir = !0), s.dosPermissions && 16 & s.dosPermissions && (s.dir = !0), s.dir && (e = m(e)), s.createFolders && (r = h(e)) && g.call(this, r, !0);
						var d = "string" === o && !1 === s.binary && !1 === s.base64;
						n && void 0 !== n.binary || (s.binary = !d), (t instanceof c && 0 === t.uncompressedSize || s.dir || !t || 0 === t.length) && (s.base64 = !1, s.binary = !0, t = "", s.compression = "STORE", o = "string");
						var w = t instanceof c || t instanceof a ? t : p.isNode && p.isStream(t) ? new f(e, t) : i.prepareContent(e, t, s.binary, s.optimizedBinaryString, s.base64);
						var b = new u(e, w, s);
						this.files[e] = b;
					}
					var o = e("./utf8"), i = e("./utils"), a = e("./stream/GenericWorker"), s = e("./stream/StreamHelper"), l = e("./defaults"), c = e("./compressedObject"), u = e("./zipObject"), d = e("./generate"), p = e("./nodejsUtils"), f = e("./nodejs/NodejsStreamInputAdapter"), h = function(e) {
						"/" === e.slice(-1) && (e = e.substring(0, e.length - 1));
						var t = e.lastIndexOf("/");
						return 0 < t ? e.substring(0, t) : "";
					}, m = function(e) {
						return "/" !== e.slice(-1) && (e += "/"), e;
					}, g = function(e, t) {
						return t = void 0 !== t ? t : l.createFolders, e = m(e), this.files[e] || r.call(this, e, null, {
							dir: !0,
							createFolders: t
						}), this.files[e];
					};
					function w(e) {
						return "[object RegExp]" === Object.prototype.toString.call(e);
					}
					t.exports = {
						load: function() {
							throw new Error("This method has been removed in JSZip 3.0, please check the upgrade guide.");
						},
						forEach: function(e) {
							var t, n, r;
							for (t in this.files) r = this.files[t], (n = t.slice(this.root.length, t.length)) && t.slice(0, this.root.length) === this.root && e(n, r);
						},
						filter: function(e) {
							var t = [];
							return this.forEach(function(n, r) {
								e(n, r) && t.push(r);
							}), t;
						},
						file: function(e, t, n) {
							if (1 !== arguments.length) return e = this.root + e, r.call(this, e, t, n), this;
							if (w(e)) {
								var o = e;
								return this.filter(function(e, t) {
									return !t.dir && o.test(e);
								});
							}
							var i = this.files[this.root + e];
							return i && !i.dir ? i : null;
						},
						folder: function(e) {
							if (!e) return this;
							if (w(e)) return this.filter(function(t, n) {
								return n.dir && e.test(t);
							});
							var t = this.root + e, n = g.call(this, t), r = this.clone();
							return r.root = n.name, r;
						},
						remove: function(e) {
							e = this.root + e;
							var t = this.files[e];
							if (t || ("/" !== e.slice(-1) && (e += "/"), t = this.files[e]), t && !t.dir) delete this.files[e];
							else for (var n = this.filter(function(t, n) {
								return n.name.slice(0, e.length) === e;
							}), r = 0; r < n.length; r++) delete this.files[n[r].name];
							return this;
						},
						generate: function() {
							throw new Error("This method has been removed in JSZip 3.0, please check the upgrade guide.");
						},
						generateInternalStream: function(e) {
							var t, n = {};
							try {
								if ((n = i.extend(e || {}, {
									streamFiles: !1,
									compression: "STORE",
									compressionOptions: null,
									type: "",
									platform: "DOS",
									comment: null,
									mimeType: "application/zip",
									encodeFileName: o.utf8encode
								})).type = n.type.toLowerCase(), n.compression = n.compression.toUpperCase(), "binarystring" === n.type && (n.type = "string"), !n.type) throw new Error("No output type specified.");
								i.checkSupport(n.type), "darwin" !== n.platform && "freebsd" !== n.platform && "linux" !== n.platform && "sunos" !== n.platform || (n.platform = "UNIX"), "win32" === n.platform && (n.platform = "DOS");
								var r = n.comment || this.comment || "";
								t = d.generateWorker(this, n, r);
							} catch (e) {
								(t = new a("error")).error(e);
							}
							return new s(t, n.type || "string", n.mimeType);
						},
						generateAsync: function(e, t) {
							return this.generateInternalStream(e).accumulate(t);
						},
						generateNodeStream: function(e, t) {
							return (e = e || {}).type || (e.type = "nodebuffer"), this.generateInternalStream(e).toNodejsStream(t);
						}
					};
				}, {
					"./compressedObject": 2,
					"./defaults": 5,
					"./generate": 9,
					"./nodejs/NodejsStreamInputAdapter": 12,
					"./nodejsUtils": 14,
					"./stream/GenericWorker": 28,
					"./stream/StreamHelper": 29,
					"./utf8": 31,
					"./utils": 32,
					"./zipObject": 35
				}],
				16: [function(e, t, n) {
					"use strict";
					t.exports = e("stream");
				}, { stream: void 0 }],
				17: [function(e, t, n) {
					"use strict";
					var r = e("./DataReader");
					function o(e) {
						r.call(this, e);
						for (var t = 0; t < this.data.length; t++) e[t] = 255 & e[t];
					}
					e("../utils").inherits(o, r), o.prototype.byteAt = function(e) {
						return this.data[this.zero + e];
					}, o.prototype.lastIndexOfSignature = function(e) {
						for (var t = e.charCodeAt(0), n = e.charCodeAt(1), r = e.charCodeAt(2), o = e.charCodeAt(3), i = this.length - 4; 0 <= i; --i) if (this.data[i] === t && this.data[i + 1] === n && this.data[i + 2] === r && this.data[i + 3] === o) return i - this.zero;
						return -1;
					}, o.prototype.readAndCheckSignature = function(e) {
						var t = e.charCodeAt(0), n = e.charCodeAt(1), r = e.charCodeAt(2), o = e.charCodeAt(3), i = this.readData(4);
						return t === i[0] && n === i[1] && r === i[2] && o === i[3];
					}, o.prototype.readData = function(e) {
						if (this.checkOffset(e), 0 === e) return [];
						var t = this.data.slice(this.zero + this.index, this.zero + this.index + e);
						return this.index += e, t;
					}, t.exports = o;
				}, {
					"../utils": 32,
					"./DataReader": 18
				}],
				18: [function(e, t, n) {
					"use strict";
					var r = e("../utils");
					function o(e) {
						this.data = e, this.length = e.length, this.index = 0, this.zero = 0;
					}
					o.prototype = {
						checkOffset: function(e) {
							this.checkIndex(this.index + e);
						},
						checkIndex: function(e) {
							if (this.length < this.zero + e || e < 0) throw new Error("End of data reached (data length = " + this.length + ", asked index = " + e + "). Corrupted zip ?");
						},
						setIndex: function(e) {
							this.checkIndex(e), this.index = e;
						},
						skip: function(e) {
							this.setIndex(this.index + e);
						},
						byteAt: function() {},
						readInt: function(e) {
							var t, n = 0;
							for (this.checkOffset(e), t = this.index + e - 1; t >= this.index; t--) n = (n << 8) + this.byteAt(t);
							return this.index += e, n;
						},
						readString: function(e) {
							return r.transformTo("string", this.readData(e));
						},
						readData: function() {},
						lastIndexOfSignature: function() {},
						readAndCheckSignature: function() {},
						readDate: function() {
							var e = this.readInt(4);
							return new Date(Date.UTC(1980 + (e >> 25 & 127), (e >> 21 & 15) - 1, e >> 16 & 31, e >> 11 & 31, e >> 5 & 63, (31 & e) << 1));
						}
					}, t.exports = o;
				}, { "../utils": 32 }],
				19: [function(e, t, n) {
					"use strict";
					var r = e("./Uint8ArrayReader");
					function o(e) {
						r.call(this, e);
					}
					e("../utils").inherits(o, r), o.prototype.readData = function(e) {
						this.checkOffset(e);
						var t = this.data.slice(this.zero + this.index, this.zero + this.index + e);
						return this.index += e, t;
					}, t.exports = o;
				}, {
					"../utils": 32,
					"./Uint8ArrayReader": 21
				}],
				20: [function(e, t, n) {
					"use strict";
					var r = e("./DataReader");
					function o(e) {
						r.call(this, e);
					}
					e("../utils").inherits(o, r), o.prototype.byteAt = function(e) {
						return this.data.charCodeAt(this.zero + e);
					}, o.prototype.lastIndexOfSignature = function(e) {
						return this.data.lastIndexOf(e) - this.zero;
					}, o.prototype.readAndCheckSignature = function(e) {
						return e === this.readData(4);
					}, o.prototype.readData = function(e) {
						this.checkOffset(e);
						var t = this.data.slice(this.zero + this.index, this.zero + this.index + e);
						return this.index += e, t;
					}, t.exports = o;
				}, {
					"../utils": 32,
					"./DataReader": 18
				}],
				21: [function(e, t, n) {
					"use strict";
					var r = e("./ArrayReader");
					function o(e) {
						r.call(this, e);
					}
					e("../utils").inherits(o, r), o.prototype.readData = function(e) {
						if (this.checkOffset(e), 0 === e) return /* @__PURE__ */ new Uint8Array(0);
						var t = this.data.subarray(this.zero + this.index, this.zero + this.index + e);
						return this.index += e, t;
					}, t.exports = o;
				}, {
					"../utils": 32,
					"./ArrayReader": 17
				}],
				22: [function(e, t, n) {
					"use strict";
					var r = e("../utils"), o = e("../support"), i = e("./ArrayReader"), a = e("./StringReader"), s = e("./NodeBufferReader"), l = e("./Uint8ArrayReader");
					t.exports = function(e) {
						var t = r.getTypeOf(e);
						return r.checkSupport(t), "string" !== t || o.uint8array ? "nodebuffer" === t ? new s(e) : o.uint8array ? new l(r.transformTo("uint8array", e)) : new i(r.transformTo("array", e)) : new a(e);
					};
				}, {
					"../support": 30,
					"../utils": 32,
					"./ArrayReader": 17,
					"./NodeBufferReader": 19,
					"./StringReader": 20,
					"./Uint8ArrayReader": 21
				}],
				23: [function(e, t, n) {
					"use strict";
					n.LOCAL_FILE_HEADER = "PK", n.CENTRAL_FILE_HEADER = "PK", n.CENTRAL_DIRECTORY_END = "PK", n.ZIP64_CENTRAL_DIRECTORY_LOCATOR = "PK\x07", n.ZIP64_CENTRAL_DIRECTORY_END = "PK", n.DATA_DESCRIPTOR = "PK\x07\b";
				}, {}],
				24: [function(e, t, n) {
					"use strict";
					var r = e("./GenericWorker"), o = e("../utils");
					function i(e) {
						r.call(this, "ConvertWorker to " + e), this.destType = e;
					}
					o.inherits(i, r), i.prototype.processChunk = function(e) {
						this.push({
							data: o.transformTo(this.destType, e.data),
							meta: e.meta
						});
					}, t.exports = i;
				}, {
					"../utils": 32,
					"./GenericWorker": 28
				}],
				25: [function(e, t, n) {
					"use strict";
					var r = e("./GenericWorker"), o = e("../crc32");
					function i() {
						r.call(this, "Crc32Probe"), this.withStreamInfo("crc32", 0);
					}
					e("../utils").inherits(i, r), i.prototype.processChunk = function(e) {
						this.streamInfo.crc32 = o(e.data, this.streamInfo.crc32 || 0), this.push(e);
					}, t.exports = i;
				}, {
					"../crc32": 4,
					"../utils": 32,
					"./GenericWorker": 28
				}],
				26: [function(e, t, n) {
					"use strict";
					var r = e("../utils"), o = e("./GenericWorker");
					function i(e) {
						o.call(this, "DataLengthProbe for " + e), this.propName = e, this.withStreamInfo(e, 0);
					}
					r.inherits(i, o), i.prototype.processChunk = function(e) {
						if (e) {
							var t = this.streamInfo[this.propName] || 0;
							this.streamInfo[this.propName] = t + e.data.length;
						}
						o.prototype.processChunk.call(this, e);
					}, t.exports = i;
				}, {
					"../utils": 32,
					"./GenericWorker": 28
				}],
				27: [function(e, t, n) {
					"use strict";
					var r = e("../utils"), o = e("./GenericWorker");
					function i(e) {
						o.call(this, "DataWorker");
						var t = this;
						this.dataIsReady = !1, this.index = 0, this.max = 0, this.data = null, this.type = "", this._tickScheduled = !1, e.then(function(e) {
							t.dataIsReady = !0, t.data = e, t.max = e && e.length || 0, t.type = r.getTypeOf(e), t.isPaused || t._tickAndRepeat();
						}, function(e) {
							t.error(e);
						});
					}
					r.inherits(i, o), i.prototype.cleanUp = function() {
						o.prototype.cleanUp.call(this), this.data = null;
					}, i.prototype.resume = function() {
						return !!o.prototype.resume.call(this) && (!this._tickScheduled && this.dataIsReady && (this._tickScheduled = !0, r.delay(this._tickAndRepeat, [], this)), !0);
					}, i.prototype._tickAndRepeat = function() {
						this._tickScheduled = !1, this.isPaused || this.isFinished || (this._tick(), this.isFinished || (r.delay(this._tickAndRepeat, [], this), this._tickScheduled = !0));
					}, i.prototype._tick = function() {
						if (this.isPaused || this.isFinished) return !1;
						var e = null, t = Math.min(this.max, this.index + 16384);
						if (this.index >= this.max) return this.end();
						switch (this.type) {
							case "string":
								e = this.data.substring(this.index, t);
								break;
							case "uint8array":
								e = this.data.subarray(this.index, t);
								break;
							case "array":
							case "nodebuffer": e = this.data.slice(this.index, t);
						}
						return this.index = t, this.push({
							data: e,
							meta: { percent: this.max ? this.index / this.max * 100 : 0 }
						});
					}, t.exports = i;
				}, {
					"../utils": 32,
					"./GenericWorker": 28
				}],
				28: [function(e, t, n) {
					"use strict";
					function r(e) {
						this.name = e || "default", this.streamInfo = {}, this.generatedError = null, this.extraStreamInfo = {}, this.isPaused = !0, this.isFinished = !1, this.isLocked = !1, this._listeners = {
							data: [],
							end: [],
							error: []
						}, this.previous = null;
					}
					r.prototype = {
						push: function(e) {
							this.emit("data", e);
						},
						end: function() {
							if (this.isFinished) return !1;
							this.flush();
							try {
								this.emit("end"), this.cleanUp(), this.isFinished = !0;
							} catch (e) {
								this.emit("error", e);
							}
							return !0;
						},
						error: function(e) {
							return !this.isFinished && (this.isPaused ? this.generatedError = e : (this.isFinished = !0, this.emit("error", e), this.previous && this.previous.error(e), this.cleanUp()), !0);
						},
						on: function(e, t) {
							return this._listeners[e].push(t), this;
						},
						cleanUp: function() {
							this.streamInfo = this.generatedError = this.extraStreamInfo = null, this._listeners = [];
						},
						emit: function(e, t) {
							if (this._listeners[e]) for (var n = 0; n < this._listeners[e].length; n++) this._listeners[e][n].call(this, t);
						},
						pipe: function(e) {
							return e.registerPrevious(this);
						},
						registerPrevious: function(e) {
							if (this.isLocked) throw new Error("The stream '" + this + "' has already been used.");
							this.streamInfo = e.streamInfo, this.mergeStreamInfo(), this.previous = e;
							var t = this;
							return e.on("data", function(e) {
								t.processChunk(e);
							}), e.on("end", function() {
								t.end();
							}), e.on("error", function(e) {
								t.error(e);
							}), this;
						},
						pause: function() {
							return !this.isPaused && !this.isFinished && (this.isPaused = !0, this.previous && this.previous.pause(), !0);
						},
						resume: function() {
							if (!this.isPaused || this.isFinished) return !1;
							var e = this.isPaused = !1;
							return this.generatedError && (this.error(this.generatedError), e = !0), this.previous && this.previous.resume(), !e;
						},
						flush: function() {},
						processChunk: function(e) {
							this.push(e);
						},
						withStreamInfo: function(e, t) {
							return this.extraStreamInfo[e] = t, this.mergeStreamInfo(), this;
						},
						mergeStreamInfo: function() {
							for (var e in this.extraStreamInfo) Object.prototype.hasOwnProperty.call(this.extraStreamInfo, e) && (this.streamInfo[e] = this.extraStreamInfo[e]);
						},
						lock: function() {
							if (this.isLocked) throw new Error("The stream '" + this + "' has already been used.");
							this.isLocked = !0, this.previous && this.previous.lock();
						},
						toString: function() {
							var e = "Worker " + this.name;
							return this.previous ? this.previous + " -> " + e : e;
						}
					}, t.exports = r;
				}, {}],
				29: [function(e, t, n) {
					"use strict";
					var r = e("../utils"), o = e("./ConvertWorker"), i = e("./GenericWorker"), a = e("../base64"), s = e("../support"), l = e("../external"), c = null;
					if (s.nodestream) try {
						c = e("../nodejs/NodejsStreamOutputAdapter");
					} catch (e) {}
					function u(e, t, n) {
						var a = t;
						switch (t) {
							case "blob":
							case "arraybuffer":
								a = "uint8array";
								break;
							case "base64": a = "string";
						}
						try {
							this._internalType = a, this._outputType = t, this._mimeType = n, r.checkSupport(a), this._worker = e.pipe(new o(a)), e.lock();
						} catch (e) {
							this._worker = new i("error"), this._worker.error(e);
						}
					}
					u.prototype = {
						accumulate: function(e) {
							return function(e, t) {
								return new l.Promise(function(n, o) {
									var i = [], s = e._internalType, l = e._outputType, c = e._mimeType;
									e.on("data", function(e, n) {
										i.push(e), t && t(n);
									}).on("error", function(e) {
										i = [], o(e);
									}).on("end", function() {
										try {
											n(function(e, t, n) {
												switch (e) {
													case "blob": return r.newBlob(r.transformTo("arraybuffer", t), n);
													case "base64": return a.encode(t);
													default: return r.transformTo(e, t);
												}
											}(l, function(e, t) {
												var n, r = 0, o = null, i = 0;
												for (n = 0; n < t.length; n++) i += t[n].length;
												switch (e) {
													case "string": return t.join("");
													case "array": return Array.prototype.concat.apply([], t);
													case "uint8array":
														for (o = new Uint8Array(i), n = 0; n < t.length; n++) o.set(t[n], r), r += t[n].length;
														return o;
													case "nodebuffer": return Buffer.concat(t);
													default: throw new Error("concat : unsupported type '" + e + "'");
												}
											}(s, i), c));
										} catch (e) {
											o(e);
										}
										i = [];
									}).resume();
								});
							}(this, e);
						},
						on: function(e, t) {
							var n = this;
							return "data" === e ? this._worker.on(e, function(e) {
								t.call(n, e.data, e.meta);
							}) : this._worker.on(e, function() {
								r.delay(t, arguments, n);
							}), this;
						},
						resume: function() {
							return r.delay(this._worker.resume, [], this._worker), this;
						},
						pause: function() {
							return this._worker.pause(), this;
						},
						toNodejsStream: function(e) {
							if (r.checkSupport("nodestream"), "nodebuffer" !== this._outputType) throw new Error(this._outputType + " is not supported by this method");
							return new c(this, { objectMode: "nodebuffer" !== this._outputType }, e);
						}
					}, t.exports = u;
				}, {
					"../base64": 1,
					"../external": 6,
					"../nodejs/NodejsStreamOutputAdapter": 13,
					"../support": 30,
					"../utils": 32,
					"./ConvertWorker": 24,
					"./GenericWorker": 28
				}],
				30: [function(e, t, n) {
					"use strict";
					if (n.base64 = !0, n.array = !0, n.string = !0, n.arraybuffer = "undefined" != typeof ArrayBuffer && "undefined" != typeof Uint8Array, n.nodebuffer = "undefined" != typeof Buffer, n.uint8array = "undefined" != typeof Uint8Array, "undefined" == typeof ArrayBuffer) n.blob = !1;
					else {
						var r = /* @__PURE__ */ new ArrayBuffer(0);
						try {
							n.blob = 0 === new Blob([r], { type: "application/zip" }).size;
						} catch (e) {
							try {
								var o = new (self.BlobBuilder || self.WebKitBlobBuilder || self.MozBlobBuilder || self.MSBlobBuilder)();
								o.append(r), n.blob = 0 === o.getBlob("application/zip").size;
							} catch (e) {
								n.blob = !1;
							}
						}
					}
					try {
						n.nodestream = !!e("readable-stream").Readable;
					} catch (e) {
						n.nodestream = !1;
					}
				}, { "readable-stream": 16 }],
				31: [function(e, t, n) {
					"use strict";
					for (var r = e("./utils"), o = e("./support"), i = e("./nodejsUtils"), a = e("./stream/GenericWorker"), s = new Array(256), l = 0; l < 256; l++) s[l] = 252 <= l ? 6 : 248 <= l ? 5 : 240 <= l ? 4 : 224 <= l ? 3 : 192 <= l ? 2 : 1;
					function c() {
						a.call(this, "utf-8 decode"), this.leftOver = null;
					}
					function u() {
						a.call(this, "utf-8 encode");
					}
					s[254] = s[254] = 1, n.utf8encode = function(e) {
						return o.nodebuffer ? i.newBufferFrom(e, "utf-8") : function(e) {
							var t, n, r, i, a, s = e.length, l = 0;
							for (i = 0; i < s; i++) 55296 == (64512 & (n = e.charCodeAt(i))) && i + 1 < s && 56320 == (64512 & (r = e.charCodeAt(i + 1))) && (n = 65536 + (n - 55296 << 10) + (r - 56320), i++), l += n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
							for (t = o.uint8array ? new Uint8Array(l) : new Array(l), i = a = 0; a < l; i++) 55296 == (64512 & (n = e.charCodeAt(i))) && i + 1 < s && 56320 == (64512 & (r = e.charCodeAt(i + 1))) && (n = 65536 + (n - 55296 << 10) + (r - 56320), i++), n < 128 ? t[a++] = n : (n < 2048 ? t[a++] = 192 | n >>> 6 : (n < 65536 ? t[a++] = 224 | n >>> 12 : (t[a++] = 240 | n >>> 18, t[a++] = 128 | n >>> 12 & 63), t[a++] = 128 | n >>> 6 & 63), t[a++] = 128 | 63 & n);
							return t;
						}(e);
					}, n.utf8decode = function(e) {
						return o.nodebuffer ? r.transformTo("nodebuffer", e).toString("utf-8") : function(e) {
							var t, n, o, i, a = e.length, l = new Array(2 * a);
							for (t = n = 0; t < a;) if ((o = e[t++]) < 128) l[n++] = o;
							else if (4 < (i = s[o])) l[n++] = 65533, t += i - 1;
							else {
								for (o &= 2 === i ? 31 : 3 === i ? 15 : 7; 1 < i && t < a;) o = o << 6 | 63 & e[t++], i--;
								1 < i ? l[n++] = 65533 : o < 65536 ? l[n++] = o : (o -= 65536, l[n++] = 55296 | o >> 10 & 1023, l[n++] = 56320 | 1023 & o);
							}
							return l.length !== n && (l.subarray ? l = l.subarray(0, n) : l.length = n), r.applyFromCharCode(l);
						}(e = r.transformTo(o.uint8array ? "uint8array" : "array", e));
					}, r.inherits(c, a), c.prototype.processChunk = function(e) {
						var t = r.transformTo(o.uint8array ? "uint8array" : "array", e.data);
						if (this.leftOver && this.leftOver.length) {
							if (o.uint8array) {
								var i = t;
								(t = new Uint8Array(i.length + this.leftOver.length)).set(this.leftOver, 0), t.set(i, this.leftOver.length);
							} else t = this.leftOver.concat(t);
							this.leftOver = null;
						}
						var a = function(e, t) {
							var n;
							for ((t = t || e.length) > e.length && (t = e.length), n = t - 1; 0 <= n && 128 == (192 & e[n]);) n--;
							return n < 0 || 0 === n ? t : n + s[e[n]] > t ? n : t;
						}(t), l = t;
						a !== t.length && (o.uint8array ? (l = t.subarray(0, a), this.leftOver = t.subarray(a, t.length)) : (l = t.slice(0, a), this.leftOver = t.slice(a, t.length))), this.push({
							data: n.utf8decode(l),
							meta: e.meta
						});
					}, c.prototype.flush = function() {
						this.leftOver && this.leftOver.length && (this.push({
							data: n.utf8decode(this.leftOver),
							meta: {}
						}), this.leftOver = null);
					}, n.Utf8DecodeWorker = c, r.inherits(u, a), u.prototype.processChunk = function(e) {
						this.push({
							data: n.utf8encode(e.data),
							meta: e.meta
						});
					}, n.Utf8EncodeWorker = u;
				}, {
					"./nodejsUtils": 14,
					"./stream/GenericWorker": 28,
					"./support": 30,
					"./utils": 32
				}],
				32: [function(e, t, n) {
					"use strict";
					var r = e("./support"), o = e("./base64"), i = e("./nodejsUtils"), a = e("./external");
					function s(e) {
						return e;
					}
					function l(e, t) {
						for (var n = 0; n < e.length; ++n) t[n] = 255 & e.charCodeAt(n);
						return t;
					}
					e("setimmediate"), n.newBlob = function(t, r) {
						n.checkSupport("blob");
						try {
							return new Blob([t], { type: r });
						} catch (e) {
							try {
								var o = new (self.BlobBuilder || self.WebKitBlobBuilder || self.MozBlobBuilder || self.MSBlobBuilder)();
								return o.append(t), o.getBlob(r);
							} catch (e) {
								throw new Error("Bug : can't construct the Blob.");
							}
						}
					};
					var c = {
						stringifyByChunk: function(e, t, n) {
							var r = [], o = 0, i = e.length;
							if (i <= n) return String.fromCharCode.apply(null, e);
							for (; o < i;) "array" === t || "nodebuffer" === t ? r.push(String.fromCharCode.apply(null, e.slice(o, Math.min(o + n, i)))) : r.push(String.fromCharCode.apply(null, e.subarray(o, Math.min(o + n, i)))), o += n;
							return r.join("");
						},
						stringifyByChar: function(e) {
							for (var t = "", n = 0; n < e.length; n++) t += String.fromCharCode(e[n]);
							return t;
						},
						applyCanBeUsed: {
							uint8array: function() {
								try {
									return r.uint8array && 1 === String.fromCharCode.apply(null, /* @__PURE__ */ new Uint8Array(1)).length;
								} catch (e) {
									return !1;
								}
							}(),
							nodebuffer: function() {
								try {
									return r.nodebuffer && 1 === String.fromCharCode.apply(null, i.allocBuffer(1)).length;
								} catch (e) {
									return !1;
								}
							}()
						}
					};
					function u(e) {
						var t = 65536, r = n.getTypeOf(e), o = !0;
						if ("uint8array" === r ? o = c.applyCanBeUsed.uint8array : "nodebuffer" === r && (o = c.applyCanBeUsed.nodebuffer), o) for (; 1 < t;) try {
							return c.stringifyByChunk(e, r, t);
						} catch (e) {
							t = Math.floor(t / 2);
						}
						return c.stringifyByChar(e);
					}
					function d(e, t) {
						for (var n = 0; n < e.length; n++) t[n] = e[n];
						return t;
					}
					n.applyFromCharCode = u;
					var p = {};
					p.string = {
						string: s,
						array: function(e) {
							return l(e, new Array(e.length));
						},
						arraybuffer: function(e) {
							return p.string.uint8array(e).buffer;
						},
						uint8array: function(e) {
							return l(e, new Uint8Array(e.length));
						},
						nodebuffer: function(e) {
							return l(e, i.allocBuffer(e.length));
						}
					}, p.array = {
						string: u,
						array: s,
						arraybuffer: function(e) {
							return new Uint8Array(e).buffer;
						},
						uint8array: function(e) {
							return new Uint8Array(e);
						},
						nodebuffer: function(e) {
							return i.newBufferFrom(e);
						}
					}, p.arraybuffer = {
						string: function(e) {
							return u(new Uint8Array(e));
						},
						array: function(e) {
							return d(new Uint8Array(e), new Array(e.byteLength));
						},
						arraybuffer: s,
						uint8array: function(e) {
							return new Uint8Array(e);
						},
						nodebuffer: function(e) {
							return i.newBufferFrom(new Uint8Array(e));
						}
					}, p.uint8array = {
						string: u,
						array: function(e) {
							return d(e, new Array(e.length));
						},
						arraybuffer: function(e) {
							return e.buffer;
						},
						uint8array: s,
						nodebuffer: function(e) {
							return i.newBufferFrom(e);
						}
					}, p.nodebuffer = {
						string: u,
						array: function(e) {
							return d(e, new Array(e.length));
						},
						arraybuffer: function(e) {
							return p.nodebuffer.uint8array(e).buffer;
						},
						uint8array: function(e) {
							return d(e, new Uint8Array(e.length));
						},
						nodebuffer: s
					}, n.transformTo = function(e, t) {
						return t = t || "", e ? (n.checkSupport(e), p[n.getTypeOf(t)][e](t)) : t;
					}, n.resolve = function(e) {
						for (var t = e.split("/"), n = [], r = 0; r < t.length; r++) {
							var o = t[r];
							"." === o || "" === o && 0 !== r && r !== t.length - 1 || (".." === o ? n.pop() : n.push(o));
						}
						return n.join("/");
					}, n.getTypeOf = function(e) {
						if ("string" == typeof e) return "string";
						var t = Object.prototype.toString.call(e);
						return "[object Array]" === t ? "array" : r.nodebuffer && i.isBuffer(e) ? "nodebuffer" : r.uint8array && "[object Uint8Array]" === t ? "uint8array" : r.arraybuffer && "[object ArrayBuffer]" === t ? "arraybuffer" : void 0;
					}, n.checkSupport = function(e) {
						if (!r[e.toLowerCase()]) throw new Error(e + " is not supported by this platform");
					}, n.MAX_VALUE_16BITS = 65535, n.MAX_VALUE_32BITS = -1, n.pretty = function(e) {
						var t, n, r = "";
						for (n = 0; n < (e || "").length; n++) r += "\\x" + ((t = e.charCodeAt(n)) < 16 ? "0" : "") + t.toString(16).toUpperCase();
						return r;
					}, n.delay = function(e, t, n) {
						setImmediate(function() {
							e.apply(n || null, t || []);
						});
					}, n.inherits = function(e, t) {
						function n() {}
						n.prototype = t.prototype, e.prototype = new n();
					}, n.extend = function() {
						var e, t, n = {};
						for (e = 0; e < arguments.length; e++) for (t in arguments[e]) Object.prototype.hasOwnProperty.call(arguments[e], t) && void 0 === n[t] && (n[t] = arguments[e][t]);
						return n;
					}, n.prepareContent = function(e, t, i, s, c) {
						return a.Promise.resolve(t).then(function(t) {
							return r.blob && (t instanceof Blob || -1 !== ["[object File]", "[object Blob]"].indexOf(Object.prototype.toString.call(t))) ? void 0 !== Blob.prototype.arrayBuffer ? t.arrayBuffer() : "undefined" != typeof FileReader ? new a.Promise(function(e, n) {
								var r = new FileReader();
								r.onload = function(t) {
									e(t.target.result);
								}, r.onerror = function(e) {
									n(e.target.error);
								}, r.readAsArrayBuffer(t);
							}) : a.Promise.reject(/* @__PURE__ */ new Error(e + " is a Blob, but we have no way of reading it.")) : t;
						}).then(function(t) {
							var u = n.getTypeOf(t);
							return u ? ("arraybuffer" === u ? t = n.transformTo("uint8array", t) : "string" === u && (c ? t = o.decode(t) : i && !0 !== s && (t = function(e) {
								return l(e, r.uint8array ? new Uint8Array(e.length) : new Array(e.length));
							}(t))), t) : a.Promise.reject(/* @__PURE__ */ new Error("Can't read the data of '" + e + "'. Is it in a supported JavaScript type (String, Blob, ArrayBuffer, etc) ?"));
						});
					};
				}, {
					"./base64": 1,
					"./external": 6,
					"./nodejsUtils": 14,
					"./support": 30,
					setimmediate: 54
				}],
				33: [function(e, t, n) {
					"use strict";
					var r = e("./reader/readerFor"), o = e("./utils"), i = e("./signature"), a = e("./zipEntry"), s = e("./support");
					function l(e) {
						this.files = [], this.loadOptions = e;
					}
					l.prototype = {
						checkSignature: function(e) {
							if (!this.reader.readAndCheckSignature(e)) {
								this.reader.index -= 4;
								var t = this.reader.readString(4);
								throw new Error("Corrupted zip or bug: unexpected signature (" + o.pretty(t) + ", expected " + o.pretty(e) + ")");
							}
						},
						isSignature: function(e, t) {
							var n = this.reader.index;
							this.reader.setIndex(e);
							var r = this.reader.readString(4) === t;
							return this.reader.setIndex(n), r;
						},
						readBlockEndOfCentral: function() {
							this.diskNumber = this.reader.readInt(2), this.diskWithCentralDirStart = this.reader.readInt(2), this.centralDirRecordsOnThisDisk = this.reader.readInt(2), this.centralDirRecords = this.reader.readInt(2), this.centralDirSize = this.reader.readInt(4), this.centralDirOffset = this.reader.readInt(4), this.zipCommentLength = this.reader.readInt(2);
							var e = this.reader.readData(this.zipCommentLength), t = s.uint8array ? "uint8array" : "array", n = o.transformTo(t, e);
							this.zipComment = this.loadOptions.decodeFileName(n);
						},
						readBlockZip64EndOfCentral: function() {
							this.zip64EndOfCentralSize = this.reader.readInt(8), this.reader.skip(4), this.diskNumber = this.reader.readInt(4), this.diskWithCentralDirStart = this.reader.readInt(4), this.centralDirRecordsOnThisDisk = this.reader.readInt(8), this.centralDirRecords = this.reader.readInt(8), this.centralDirSize = this.reader.readInt(8), this.centralDirOffset = this.reader.readInt(8), this.zip64ExtensibleData = {};
							for (var e, t, n, r = this.zip64EndOfCentralSize - 44; 0 < r;) e = this.reader.readInt(2), t = this.reader.readInt(4), n = this.reader.readData(t), this.zip64ExtensibleData[e] = {
								id: e,
								length: t,
								value: n
							};
						},
						readBlockZip64EndOfCentralLocator: function() {
							if (this.diskWithZip64CentralDirStart = this.reader.readInt(4), this.relativeOffsetEndOfZip64CentralDir = this.reader.readInt(8), this.disksCount = this.reader.readInt(4), 1 < this.disksCount) throw new Error("Multi-volumes zip are not supported");
						},
						readLocalFiles: function() {
							for (var e, t = 0; t < this.files.length; t++) e = this.files[t], this.reader.setIndex(e.localHeaderOffset), this.checkSignature(i.LOCAL_FILE_HEADER), e.readLocalPart(this.reader), e.handleUTF8(), e.processAttributes();
						},
						readCentralDir: function() {
							var e;
							for (this.reader.setIndex(this.centralDirOffset); this.reader.readAndCheckSignature(i.CENTRAL_FILE_HEADER);) (e = new a({ zip64: this.zip64 }, this.loadOptions)).readCentralPart(this.reader), this.files.push(e);
							if (this.centralDirRecords !== this.files.length && 0 !== this.centralDirRecords && 0 === this.files.length) throw new Error("Corrupted zip or bug: expected " + this.centralDirRecords + " records in central dir, got " + this.files.length);
						},
						readEndOfCentral: function() {
							var e = this.reader.lastIndexOfSignature(i.CENTRAL_DIRECTORY_END);
							if (e < 0) throw this.isSignature(0, i.LOCAL_FILE_HEADER) ? /* @__PURE__ */ new Error("Corrupted zip: can't find end of central directory") : /* @__PURE__ */ new Error("Can't find end of central directory : is this a zip file ? If it is, see https://stuk.github.io/jszip/documentation/howto/read_zip.html");
							this.reader.setIndex(e);
							var t = e;
							if (this.checkSignature(i.CENTRAL_DIRECTORY_END), this.readBlockEndOfCentral(), this.diskNumber === o.MAX_VALUE_16BITS || this.diskWithCentralDirStart === o.MAX_VALUE_16BITS || this.centralDirRecordsOnThisDisk === o.MAX_VALUE_16BITS || this.centralDirRecords === o.MAX_VALUE_16BITS || this.centralDirSize === o.MAX_VALUE_32BITS || this.centralDirOffset === o.MAX_VALUE_32BITS) {
								if (this.zip64 = !0, (e = this.reader.lastIndexOfSignature(i.ZIP64_CENTRAL_DIRECTORY_LOCATOR)) < 0) throw new Error("Corrupted zip: can't find the ZIP64 end of central directory locator");
								if (this.reader.setIndex(e), this.checkSignature(i.ZIP64_CENTRAL_DIRECTORY_LOCATOR), this.readBlockZip64EndOfCentralLocator(), !this.isSignature(this.relativeOffsetEndOfZip64CentralDir, i.ZIP64_CENTRAL_DIRECTORY_END) && (this.relativeOffsetEndOfZip64CentralDir = this.reader.lastIndexOfSignature(i.ZIP64_CENTRAL_DIRECTORY_END), this.relativeOffsetEndOfZip64CentralDir < 0)) throw new Error("Corrupted zip: can't find the ZIP64 end of central directory");
								this.reader.setIndex(this.relativeOffsetEndOfZip64CentralDir), this.checkSignature(i.ZIP64_CENTRAL_DIRECTORY_END), this.readBlockZip64EndOfCentral();
							}
							var n = this.centralDirOffset + this.centralDirSize;
							this.zip64 && (n += 20, n += 12 + this.zip64EndOfCentralSize);
							var r = t - n;
							if (0 < r) this.isSignature(t, i.CENTRAL_FILE_HEADER) || (this.reader.zero = r);
							else if (r < 0) throw new Error("Corrupted zip: missing " + Math.abs(r) + " bytes.");
						},
						prepareReader: function(e) {
							this.reader = r(e);
						},
						load: function(e) {
							this.prepareReader(e), this.readEndOfCentral(), this.readCentralDir(), this.readLocalFiles();
						}
					}, t.exports = l;
				}, {
					"./reader/readerFor": 22,
					"./signature": 23,
					"./support": 30,
					"./utils": 32,
					"./zipEntry": 34
				}],
				34: [function(e, t, n) {
					"use strict";
					var r = e("./reader/readerFor"), o = e("./utils"), i = e("./compressedObject"), a = e("./crc32"), s = e("./utf8"), l = e("./compressions"), c = e("./support");
					function u(e, t) {
						this.options = e, this.loadOptions = t;
					}
					u.prototype = {
						isEncrypted: function() {
							return !(1 & ~this.bitFlag);
						},
						useUTF8: function() {
							return !(2048 & ~this.bitFlag);
						},
						readLocalPart: function(e) {
							var t, n;
							if (e.skip(22), this.fileNameLength = e.readInt(2), n = e.readInt(2), this.fileName = e.readData(this.fileNameLength), e.skip(n), -1 === this.compressedSize || -1 === this.uncompressedSize) throw new Error("Bug or corrupted zip : didn't get enough information from the central directory (compressedSize === -1 || uncompressedSize === -1)");
							if (null === (t = function(e) {
								for (var t in l) if (Object.prototype.hasOwnProperty.call(l, t) && l[t].magic === e) return l[t];
								return null;
							}(this.compressionMethod))) throw new Error("Corrupted zip : compression " + o.pretty(this.compressionMethod) + " unknown (inner file : " + o.transformTo("string", this.fileName) + ")");
							this.decompressed = new i(this.compressedSize, this.uncompressedSize, this.crc32, t, e.readData(this.compressedSize));
						},
						readCentralPart: function(e) {
							this.versionMadeBy = e.readInt(2), e.skip(2), this.bitFlag = e.readInt(2), this.compressionMethod = e.readString(2), this.date = e.readDate(), this.crc32 = e.readInt(4), this.compressedSize = e.readInt(4), this.uncompressedSize = e.readInt(4);
							var t = e.readInt(2);
							if (this.extraFieldsLength = e.readInt(2), this.fileCommentLength = e.readInt(2), this.diskNumberStart = e.readInt(2), this.internalFileAttributes = e.readInt(2), this.externalFileAttributes = e.readInt(4), this.localHeaderOffset = e.readInt(4), this.isEncrypted()) throw new Error("Encrypted zip are not supported");
							e.skip(t), this.readExtraFields(e), this.parseZIP64ExtraField(e), this.fileComment = e.readData(this.fileCommentLength);
						},
						processAttributes: function() {
							this.unixPermissions = null, this.dosPermissions = null;
							var e = this.versionMadeBy >> 8;
							this.dir = !!(16 & this.externalFileAttributes), 0 == e && (this.dosPermissions = 63 & this.externalFileAttributes), 3 == e && (this.unixPermissions = this.externalFileAttributes >> 16 & 65535), this.dir || "/" !== this.fileNameStr.slice(-1) || (this.dir = !0);
						},
						parseZIP64ExtraField: function() {
							if (this.extraFields[1]) {
								var e = r(this.extraFields[1].value);
								this.uncompressedSize === o.MAX_VALUE_32BITS && (this.uncompressedSize = e.readInt(8)), this.compressedSize === o.MAX_VALUE_32BITS && (this.compressedSize = e.readInt(8)), this.localHeaderOffset === o.MAX_VALUE_32BITS && (this.localHeaderOffset = e.readInt(8)), this.diskNumberStart === o.MAX_VALUE_32BITS && (this.diskNumberStart = e.readInt(4));
							}
						},
						readExtraFields: function(e) {
							var t, n, r, o = e.index + this.extraFieldsLength;
							for (this.extraFields || (this.extraFields = {}); e.index + 4 < o;) t = e.readInt(2), n = e.readInt(2), r = e.readData(n), this.extraFields[t] = {
								id: t,
								length: n,
								value: r
							};
							e.setIndex(o);
						},
						handleUTF8: function() {
							var e = c.uint8array ? "uint8array" : "array";
							if (this.useUTF8()) this.fileNameStr = s.utf8decode(this.fileName), this.fileCommentStr = s.utf8decode(this.fileComment);
							else {
								var t = this.findExtraFieldUnicodePath();
								if (null !== t) this.fileNameStr = t;
								else {
									var n = o.transformTo(e, this.fileName);
									this.fileNameStr = this.loadOptions.decodeFileName(n);
								}
								var r = this.findExtraFieldUnicodeComment();
								if (null !== r) this.fileCommentStr = r;
								else {
									var i = o.transformTo(e, this.fileComment);
									this.fileCommentStr = this.loadOptions.decodeFileName(i);
								}
							}
						},
						findExtraFieldUnicodePath: function() {
							var e = this.extraFields[28789];
							if (e) {
								var t = r(e.value);
								return 1 !== t.readInt(1) || a(this.fileName) !== t.readInt(4) ? null : s.utf8decode(t.readData(e.length - 5));
							}
							return null;
						},
						findExtraFieldUnicodeComment: function() {
							var e = this.extraFields[25461];
							if (e) {
								var t = r(e.value);
								return 1 !== t.readInt(1) || a(this.fileComment) !== t.readInt(4) ? null : s.utf8decode(t.readData(e.length - 5));
							}
							return null;
						}
					}, t.exports = u;
				}, {
					"./compressedObject": 2,
					"./compressions": 3,
					"./crc32": 4,
					"./reader/readerFor": 22,
					"./support": 30,
					"./utf8": 31,
					"./utils": 32
				}],
				35: [function(e, t, n) {
					"use strict";
					function r(e, t, n) {
						this.name = e, this.dir = n.dir, this.date = n.date, this.comment = n.comment, this.unixPermissions = n.unixPermissions, this.dosPermissions = n.dosPermissions, this._data = t, this._dataBinary = n.binary, this.options = {
							compression: n.compression,
							compressionOptions: n.compressionOptions
						};
					}
					var o = e("./stream/StreamHelper"), i = e("./stream/DataWorker"), a = e("./utf8"), s = e("./compressedObject"), l = e("./stream/GenericWorker");
					r.prototype = {
						internalStream: function(e) {
							var t = null, n = "string";
							try {
								if (!e) throw new Error("No output type specified.");
								var r = "string" === (n = e.toLowerCase()) || "text" === n;
								"binarystring" !== n && "text" !== n || (n = "string"), t = this._decompressWorker();
								var i = !this._dataBinary;
								i && !r && (t = t.pipe(new a.Utf8EncodeWorker())), !i && r && (t = t.pipe(new a.Utf8DecodeWorker()));
							} catch (e) {
								(t = new l("error")).error(e);
							}
							return new o(t, n, "");
						},
						async: function(e, t) {
							return this.internalStream(e).accumulate(t);
						},
						nodeStream: function(e, t) {
							return this.internalStream(e || "nodebuffer").toNodejsStream(t);
						},
						_compressWorker: function(e, t) {
							if (this._data instanceof s && this._data.compression.magic === e.magic) return this._data.getCompressedWorker();
							var n = this._decompressWorker();
							return this._dataBinary || (n = n.pipe(new a.Utf8EncodeWorker())), s.createWorkerFrom(n, e, t);
						},
						_decompressWorker: function() {
							return this._data instanceof s ? this._data.getContentWorker() : this._data instanceof l ? this._data : new i(this._data);
						}
					};
					for (var c = [
						"asText",
						"asBinary",
						"asNodeBuffer",
						"asUint8Array",
						"asArrayBuffer"
					], u = function() {
						throw new Error("This method has been removed in JSZip 3.0, please check the upgrade guide.");
					}, d = 0; d < c.length; d++) r.prototype[c[d]] = u;
					t.exports = r;
				}, {
					"./compressedObject": 2,
					"./stream/DataWorker": 27,
					"./stream/GenericWorker": 28,
					"./stream/StreamHelper": 29,
					"./utf8": 31
				}],
				36: [function(e, t, n) {
					(function(e) {
						"use strict";
						var n, r, o = e.MutationObserver || e.WebKitMutationObserver;
						if (o) {
							var i = 0, a = new o(u), s = e.document.createTextNode("");
							a.observe(s, { characterData: !0 }), n = function() {
								s.data = i = ++i % 2;
							};
						} else if (e.setImmediate || void 0 === e.MessageChannel) n = "document" in e && "onreadystatechange" in e.document.createElement("script") ? function() {
							var t = e.document.createElement("script");
							t.onreadystatechange = function() {
								u(), t.onreadystatechange = null, t.parentNode.removeChild(t), t = null;
							}, e.document.documentElement.appendChild(t);
						} : function() {
							setTimeout(u, 0);
						};
						else {
							var l = new e.MessageChannel();
							l.port1.onmessage = u, n = function() {
								l.port2.postMessage(0);
							};
						}
						var c = [];
						function u() {
							var e, t;
							r = !0;
							for (var n = c.length; n;) {
								for (t = c, c = [], e = -1; ++e < n;) t[e]();
								n = c.length;
							}
							r = !1;
						}
						t.exports = function(e) {
							1 !== c.push(e) || r || n();
						};
					}).call(this, "undefined" != typeof global ? global : "undefined" != typeof self ? self : "undefined" != typeof window ? window : {});
				}, {}],
				37: [function(e, t, n) {
					"use strict";
					var r = e("immediate");
					function o() {}
					var i = {}, a = ["REJECTED"], s = ["FULFILLED"], l = ["PENDING"];
					function c(e) {
						if ("function" != typeof e) throw new TypeError("resolver must be a function");
						this.state = l, this.queue = [], this.outcome = void 0, e !== o && f(this, e);
					}
					function u(e, t, n) {
						this.promise = e, "function" == typeof t && (this.onFulfilled = t, this.callFulfilled = this.otherCallFulfilled), "function" == typeof n && (this.onRejected = n, this.callRejected = this.otherCallRejected);
					}
					function d(e, t, n) {
						r(function() {
							var r;
							try {
								r = t(n);
							} catch (r) {
								return i.reject(e, r);
							}
							r === e ? i.reject(e, /* @__PURE__ */ new TypeError("Cannot resolve promise with itself")) : i.resolve(e, r);
						});
					}
					function p(e) {
						var t = e && e.then;
						if (e && ("object" == typeof e || "function" == typeof e) && "function" == typeof t) return function() {
							t.apply(e, arguments);
						};
					}
					function f(e, t) {
						var n = !1;
						function r(t) {
							n || (n = !0, i.reject(e, t));
						}
						function o(t) {
							n || (n = !0, i.resolve(e, t));
						}
						var a = h(function() {
							t(o, r);
						});
						"error" === a.status && r(a.value);
					}
					function h(e, t) {
						var n = {};
						try {
							n.value = e(t), n.status = "success";
						} catch (e) {
							n.status = "error", n.value = e;
						}
						return n;
					}
					(t.exports = c).prototype.finally = function(e) {
						if ("function" != typeof e) return this;
						var t = this.constructor;
						return this.then(function(n) {
							return t.resolve(e()).then(function() {
								return n;
							});
						}, function(n) {
							return t.resolve(e()).then(function() {
								throw n;
							});
						});
					}, c.prototype.catch = function(e) {
						return this.then(null, e);
					}, c.prototype.then = function(e, t) {
						if ("function" != typeof e && this.state === s || "function" != typeof t && this.state === a) return this;
						var n = new this.constructor(o);
						return this.state !== l ? d(n, this.state === s ? e : t, this.outcome) : this.queue.push(new u(n, e, t)), n;
					}, u.prototype.callFulfilled = function(e) {
						i.resolve(this.promise, e);
					}, u.prototype.otherCallFulfilled = function(e) {
						d(this.promise, this.onFulfilled, e);
					}, u.prototype.callRejected = function(e) {
						i.reject(this.promise, e);
					}, u.prototype.otherCallRejected = function(e) {
						d(this.promise, this.onRejected, e);
					}, i.resolve = function(e, t) {
						var n = h(p, t);
						if ("error" === n.status) return i.reject(e, n.value);
						var r = n.value;
						if (r) f(e, r);
						else {
							e.state = s, e.outcome = t;
							for (var o = -1, a = e.queue.length; ++o < a;) e.queue[o].callFulfilled(t);
						}
						return e;
					}, i.reject = function(e, t) {
						e.state = a, e.outcome = t;
						for (var n = -1, r = e.queue.length; ++n < r;) e.queue[n].callRejected(t);
						return e;
					}, c.resolve = function(e) {
						return e instanceof this ? e : i.resolve(new this(o), e);
					}, c.reject = function(e) {
						var t = new this(o);
						return i.reject(t, e);
					}, c.all = function(e) {
						var t = this;
						if ("[object Array]" !== Object.prototype.toString.call(e)) return this.reject(/* @__PURE__ */ new TypeError("must be an array"));
						var n = e.length, r = !1;
						if (!n) return this.resolve([]);
						for (var a = new Array(n), s = 0, l = -1, c = new this(o); ++l < n;) u(e[l], l);
						return c;
						function u(e, o) {
							t.resolve(e).then(function(e) {
								a[o] = e, ++s !== n || r || (r = !0, i.resolve(c, a));
							}, function(e) {
								r || (r = !0, i.reject(c, e));
							});
						}
					}, c.race = function(e) {
						if ("[object Array]" !== Object.prototype.toString.call(e)) return this.reject(/* @__PURE__ */ new TypeError("must be an array"));
						var t = e.length, n = !1;
						if (!t) return this.resolve([]);
						for (var r, a = -1, s = new this(o); ++a < t;) r = e[a], this.resolve(r).then(function(e) {
							n || (n = !0, i.resolve(s, e));
						}, function(e) {
							n || (n = !0, i.reject(s, e));
						});
						return s;
					};
				}, { immediate: 36 }],
				38: [function(e, t, n) {
					"use strict";
					var r = {};
					(0, e("./lib/utils/common").assign)(r, e("./lib/deflate"), e("./lib/inflate"), e("./lib/zlib/constants")), t.exports = r;
				}, {
					"./lib/deflate": 39,
					"./lib/inflate": 40,
					"./lib/utils/common": 41,
					"./lib/zlib/constants": 44
				}],
				39: [function(e, t, n) {
					"use strict";
					var r = e("./zlib/deflate"), o = e("./utils/common"), i = e("./utils/strings"), a = e("./zlib/messages"), s = e("./zlib/zstream"), l = Object.prototype.toString;
					function c(e) {
						if (!(this instanceof c)) return new c(e);
						this.options = o.assign({
							level: -1,
							method: 8,
							chunkSize: 16384,
							windowBits: 15,
							memLevel: 8,
							strategy: 0,
							to: ""
						}, e || {});
						var t = this.options;
						t.raw && 0 < t.windowBits ? t.windowBits = -t.windowBits : t.gzip && 0 < t.windowBits && t.windowBits < 16 && (t.windowBits += 16), this.err = 0, this.msg = "", this.ended = !1, this.chunks = [], this.strm = new s(), this.strm.avail_out = 0;
						var n = r.deflateInit2(this.strm, t.level, t.method, t.windowBits, t.memLevel, t.strategy);
						if (0 !== n) throw new Error(a[n]);
						if (t.header && r.deflateSetHeader(this.strm, t.header), t.dictionary) {
							var u = "string" == typeof t.dictionary ? i.string2buf(t.dictionary) : "[object ArrayBuffer]" === l.call(t.dictionary) ? new Uint8Array(t.dictionary) : t.dictionary;
							if (0 !== (n = r.deflateSetDictionary(this.strm, u))) throw new Error(a[n]);
							this._dict_set = !0;
						}
					}
					function u(e, t) {
						var n = new c(t);
						if (n.push(e, !0), n.err) throw n.msg || a[n.err];
						return n.result;
					}
					c.prototype.push = function(e, t) {
						var n, a, s = this.strm, c = this.options.chunkSize;
						if (this.ended) return !1;
						a = t === ~~t ? t : !0 === t ? 4 : 0, "string" == typeof e ? s.input = i.string2buf(e) : "[object ArrayBuffer]" === l.call(e) ? s.input = new Uint8Array(e) : s.input = e, s.next_in = 0, s.avail_in = s.input.length;
						do {
							if (0 === s.avail_out && (s.output = new o.Buf8(c), s.next_out = 0, s.avail_out = c), 1 !== (n = r.deflate(s, a)) && 0 !== n) return this.onEnd(n), !(this.ended = !0);
							0 !== s.avail_out && (0 !== s.avail_in || 4 !== a && 2 !== a) || ("string" === this.options.to ? this.onData(i.buf2binstring(o.shrinkBuf(s.output, s.next_out))) : this.onData(o.shrinkBuf(s.output, s.next_out)));
						} while ((0 < s.avail_in || 0 === s.avail_out) && 1 !== n);
						return 4 === a ? (n = r.deflateEnd(this.strm), this.onEnd(n), this.ended = !0, 0 === n) : 2 !== a || (this.onEnd(0), !(s.avail_out = 0));
					}, c.prototype.onData = function(e) {
						this.chunks.push(e);
					}, c.prototype.onEnd = function(e) {
						0 === e && ("string" === this.options.to ? this.result = this.chunks.join("") : this.result = o.flattenChunks(this.chunks)), this.chunks = [], this.err = e, this.msg = this.strm.msg;
					}, n.Deflate = c, n.deflate = u, n.deflateRaw = function(e, t) {
						return (t = t || {}).raw = !0, u(e, t);
					}, n.gzip = function(e, t) {
						return (t = t || {}).gzip = !0, u(e, t);
					};
				}, {
					"./utils/common": 41,
					"./utils/strings": 42,
					"./zlib/deflate": 46,
					"./zlib/messages": 51,
					"./zlib/zstream": 53
				}],
				40: [function(e, t, n) {
					"use strict";
					var r = e("./zlib/inflate"), o = e("./utils/common"), i = e("./utils/strings"), a = e("./zlib/constants"), s = e("./zlib/messages"), l = e("./zlib/zstream"), c = e("./zlib/gzheader"), u = Object.prototype.toString;
					function d(e) {
						if (!(this instanceof d)) return new d(e);
						this.options = o.assign({
							chunkSize: 16384,
							windowBits: 0,
							to: ""
						}, e || {});
						var t = this.options;
						t.raw && 0 <= t.windowBits && t.windowBits < 16 && (t.windowBits = -t.windowBits, 0 === t.windowBits && (t.windowBits = -15)), !(0 <= t.windowBits && t.windowBits < 16) || e && e.windowBits || (t.windowBits += 32), 15 < t.windowBits && t.windowBits < 48 && !(15 & t.windowBits) && (t.windowBits |= 15), this.err = 0, this.msg = "", this.ended = !1, this.chunks = [], this.strm = new l(), this.strm.avail_out = 0;
						var n = r.inflateInit2(this.strm, t.windowBits);
						if (n !== a.Z_OK) throw new Error(s[n]);
						this.header = new c(), r.inflateGetHeader(this.strm, this.header);
					}
					function p(e, t) {
						var n = new d(t);
						if (n.push(e, !0), n.err) throw n.msg || s[n.err];
						return n.result;
					}
					d.prototype.push = function(e, t) {
						var n, s, l, c, d, p, f = this.strm, h = this.options.chunkSize, m = this.options.dictionary, g = !1;
						if (this.ended) return !1;
						s = t === ~~t ? t : !0 === t ? a.Z_FINISH : a.Z_NO_FLUSH, "string" == typeof e ? f.input = i.binstring2buf(e) : "[object ArrayBuffer]" === u.call(e) ? f.input = new Uint8Array(e) : f.input = e, f.next_in = 0, f.avail_in = f.input.length;
						do {
							if (0 === f.avail_out && (f.output = new o.Buf8(h), f.next_out = 0, f.avail_out = h), (n = r.inflate(f, a.Z_NO_FLUSH)) === a.Z_NEED_DICT && m && (p = "string" == typeof m ? i.string2buf(m) : "[object ArrayBuffer]" === u.call(m) ? new Uint8Array(m) : m, n = r.inflateSetDictionary(this.strm, p)), n === a.Z_BUF_ERROR && !0 === g && (n = a.Z_OK, g = !1), n !== a.Z_STREAM_END && n !== a.Z_OK) return this.onEnd(n), !(this.ended = !0);
							f.next_out && (0 !== f.avail_out && n !== a.Z_STREAM_END && (0 !== f.avail_in || s !== a.Z_FINISH && s !== a.Z_SYNC_FLUSH) || ("string" === this.options.to ? (l = i.utf8border(f.output, f.next_out), c = f.next_out - l, d = i.buf2string(f.output, l), f.next_out = c, f.avail_out = h - c, c && o.arraySet(f.output, f.output, l, c, 0), this.onData(d)) : this.onData(o.shrinkBuf(f.output, f.next_out)))), 0 === f.avail_in && 0 === f.avail_out && (g = !0);
						} while ((0 < f.avail_in || 0 === f.avail_out) && n !== a.Z_STREAM_END);
						return n === a.Z_STREAM_END && (s = a.Z_FINISH), s === a.Z_FINISH ? (n = r.inflateEnd(this.strm), this.onEnd(n), this.ended = !0, n === a.Z_OK) : s !== a.Z_SYNC_FLUSH || (this.onEnd(a.Z_OK), !(f.avail_out = 0));
					}, d.prototype.onData = function(e) {
						this.chunks.push(e);
					}, d.prototype.onEnd = function(e) {
						e === a.Z_OK && ("string" === this.options.to ? this.result = this.chunks.join("") : this.result = o.flattenChunks(this.chunks)), this.chunks = [], this.err = e, this.msg = this.strm.msg;
					}, n.Inflate = d, n.inflate = p, n.inflateRaw = function(e, t) {
						return (t = t || {}).raw = !0, p(e, t);
					}, n.ungzip = p;
				}, {
					"./utils/common": 41,
					"./utils/strings": 42,
					"./zlib/constants": 44,
					"./zlib/gzheader": 47,
					"./zlib/inflate": 49,
					"./zlib/messages": 51,
					"./zlib/zstream": 53
				}],
				41: [function(e, t, n) {
					"use strict";
					var r = "undefined" != typeof Uint8Array && "undefined" != typeof Uint16Array && "undefined" != typeof Int32Array;
					n.assign = function(e) {
						for (var t = Array.prototype.slice.call(arguments, 1); t.length;) {
							var n = t.shift();
							if (n) {
								if ("object" != typeof n) throw new TypeError(n + "must be non-object");
								for (var r in n) n.hasOwnProperty(r) && (e[r] = n[r]);
							}
						}
						return e;
					}, n.shrinkBuf = function(e, t) {
						return e.length === t ? e : e.subarray ? e.subarray(0, t) : (e.length = t, e);
					};
					var o = {
						arraySet: function(e, t, n, r, o) {
							if (t.subarray && e.subarray) e.set(t.subarray(n, n + r), o);
							else for (var i = 0; i < r; i++) e[o + i] = t[n + i];
						},
						flattenChunks: function(e) {
							for (var t, n, r, o, i = t = 0, a = e.length; i < a; i++) t += e[i].length;
							for (o = new Uint8Array(t), i = n = 0, a = e.length; i < a; i++) r = e[i], o.set(r, n), n += r.length;
							return o;
						}
					}, i = {
						arraySet: function(e, t, n, r, o) {
							for (var i = 0; i < r; i++) e[o + i] = t[n + i];
						},
						flattenChunks: function(e) {
							return [].concat.apply([], e);
						}
					};
					n.setTyped = function(e) {
						e ? (n.Buf8 = Uint8Array, n.Buf16 = Uint16Array, n.Buf32 = Int32Array, n.assign(n, o)) : (n.Buf8 = Array, n.Buf16 = Array, n.Buf32 = Array, n.assign(n, i));
					}, n.setTyped(r);
				}, {}],
				42: [function(e, t, n) {
					"use strict";
					var r = e("./common"), o = !0, i = !0;
					try {
						String.fromCharCode.apply(null, [0]);
					} catch (e) {
						o = !1;
					}
					try {
						String.fromCharCode.apply(null, /* @__PURE__ */ new Uint8Array(1));
					} catch (e) {
						i = !1;
					}
					for (var a = new r.Buf8(256), s = 0; s < 256; s++) a[s] = 252 <= s ? 6 : 248 <= s ? 5 : 240 <= s ? 4 : 224 <= s ? 3 : 192 <= s ? 2 : 1;
					function l(e, t) {
						if (t < 65537 && (e.subarray && i || !e.subarray && o)) return String.fromCharCode.apply(null, r.shrinkBuf(e, t));
						for (var n = "", a = 0; a < t; a++) n += String.fromCharCode(e[a]);
						return n;
					}
					a[254] = a[254] = 1, n.string2buf = function(e) {
						var t, n, o, i, a, s = e.length, l = 0;
						for (i = 0; i < s; i++) 55296 == (64512 & (n = e.charCodeAt(i))) && i + 1 < s && 56320 == (64512 & (o = e.charCodeAt(i + 1))) && (n = 65536 + (n - 55296 << 10) + (o - 56320), i++), l += n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
						for (t = new r.Buf8(l), i = a = 0; a < l; i++) 55296 == (64512 & (n = e.charCodeAt(i))) && i + 1 < s && 56320 == (64512 & (o = e.charCodeAt(i + 1))) && (n = 65536 + (n - 55296 << 10) + (o - 56320), i++), n < 128 ? t[a++] = n : (n < 2048 ? t[a++] = 192 | n >>> 6 : (n < 65536 ? t[a++] = 224 | n >>> 12 : (t[a++] = 240 | n >>> 18, t[a++] = 128 | n >>> 12 & 63), t[a++] = 128 | n >>> 6 & 63), t[a++] = 128 | 63 & n);
						return t;
					}, n.buf2binstring = function(e) {
						return l(e, e.length);
					}, n.binstring2buf = function(e) {
						for (var t = new r.Buf8(e.length), n = 0, o = t.length; n < o; n++) t[n] = e.charCodeAt(n);
						return t;
					}, n.buf2string = function(e, t) {
						var n, r, o, i, s = t || e.length, c = new Array(2 * s);
						for (n = r = 0; n < s;) if ((o = e[n++]) < 128) c[r++] = o;
						else if (4 < (i = a[o])) c[r++] = 65533, n += i - 1;
						else {
							for (o &= 2 === i ? 31 : 3 === i ? 15 : 7; 1 < i && n < s;) o = o << 6 | 63 & e[n++], i--;
							1 < i ? c[r++] = 65533 : o < 65536 ? c[r++] = o : (o -= 65536, c[r++] = 55296 | o >> 10 & 1023, c[r++] = 56320 | 1023 & o);
						}
						return l(c, r);
					}, n.utf8border = function(e, t) {
						var n;
						for ((t = t || e.length) > e.length && (t = e.length), n = t - 1; 0 <= n && 128 == (192 & e[n]);) n--;
						return n < 0 || 0 === n ? t : n + a[e[n]] > t ? n : t;
					};
				}, { "./common": 41 }],
				43: [function(e, t, n) {
					"use strict";
					t.exports = function(e, t, n, r) {
						for (var o = 65535 & e, i = e >>> 16 & 65535, a = 0; 0 !== n;) {
							for (n -= a = 2e3 < n ? 2e3 : n; i = i + (o = o + t[r++] | 0) | 0, --a;);
							o %= 65521, i %= 65521;
						}
						return o | i << 16;
					};
				}, {}],
				44: [function(e, t, n) {
					"use strict";
					t.exports = {
						Z_NO_FLUSH: 0,
						Z_PARTIAL_FLUSH: 1,
						Z_SYNC_FLUSH: 2,
						Z_FULL_FLUSH: 3,
						Z_FINISH: 4,
						Z_BLOCK: 5,
						Z_TREES: 6,
						Z_OK: 0,
						Z_STREAM_END: 1,
						Z_NEED_DICT: 2,
						Z_ERRNO: -1,
						Z_STREAM_ERROR: -2,
						Z_DATA_ERROR: -3,
						Z_BUF_ERROR: -5,
						Z_NO_COMPRESSION: 0,
						Z_BEST_SPEED: 1,
						Z_BEST_COMPRESSION: 9,
						Z_DEFAULT_COMPRESSION: -1,
						Z_FILTERED: 1,
						Z_HUFFMAN_ONLY: 2,
						Z_RLE: 3,
						Z_FIXED: 4,
						Z_DEFAULT_STRATEGY: 0,
						Z_BINARY: 0,
						Z_TEXT: 1,
						Z_UNKNOWN: 2,
						Z_DEFLATED: 8
					};
				}, {}],
				45: [function(e, t, n) {
					"use strict";
					var r = function() {
						for (var e, t = [], n = 0; n < 256; n++) {
							e = n;
							for (var r = 0; r < 8; r++) e = 1 & e ? 3988292384 ^ e >>> 1 : e >>> 1;
							t[n] = e;
						}
						return t;
					}();
					t.exports = function(e, t, n, o) {
						var i = r, a = o + n;
						e ^= -1;
						for (var s = o; s < a; s++) e = e >>> 8 ^ i[255 & (e ^ t[s])];
						return -1 ^ e;
					};
				}, {}],
				46: [function(e, t, n) {
					"use strict";
					var r, o = e("../utils/common"), i = e("./trees"), a = e("./adler32"), s = e("./crc32"), l = e("./messages"), c = -2, u = 258, d = 262, p = 113;
					function f(e, t) {
						return e.msg = l[t], t;
					}
					function h(e) {
						return (e << 1) - (4 < e ? 9 : 0);
					}
					function m(e) {
						for (var t = e.length; 0 <= --t;) e[t] = 0;
					}
					function g(e) {
						var t = e.state, n = t.pending;
						n > e.avail_out && (n = e.avail_out), 0 !== n && (o.arraySet(e.output, t.pending_buf, t.pending_out, n, e.next_out), e.next_out += n, t.pending_out += n, e.total_out += n, e.avail_out -= n, t.pending -= n, 0 === t.pending && (t.pending_out = 0));
					}
					function w(e, t) {
						i._tr_flush_block(e, 0 <= e.block_start ? e.block_start : -1, e.strstart - e.block_start, t), e.block_start = e.strstart, g(e.strm);
					}
					function b(e, t) {
						e.pending_buf[e.pending++] = t;
					}
					function v(e, t) {
						e.pending_buf[e.pending++] = t >>> 8 & 255, e.pending_buf[e.pending++] = 255 & t;
					}
					function y(e, t) {
						var n, r, o = e.max_chain_length, i = e.strstart, a = e.prev_length, s = e.nice_match, l = e.strstart > e.w_size - d ? e.strstart - (e.w_size - d) : 0, c = e.window, p = e.w_mask, f = e.prev, h = e.strstart + u, m = c[i + a - 1], g = c[i + a];
						e.prev_length >= e.good_match && (o >>= 2), s > e.lookahead && (s = e.lookahead);
						do
							if (c[(n = t) + a] === g && c[n + a - 1] === m && c[n] === c[i] && c[++n] === c[i + 1]) {
								i += 2, n++;
								do								;
while (c[++i] === c[++n] && c[++i] === c[++n] && c[++i] === c[++n] && c[++i] === c[++n] && c[++i] === c[++n] && c[++i] === c[++n] && c[++i] === c[++n] && c[++i] === c[++n] && i < h);
								if (r = u - (h - i), i = h - u, a < r) {
									if (e.match_start = t, s <= (a = r)) break;
									m = c[i + a - 1], g = c[i + a];
								}
							}
						while ((t = f[t & p]) > l && 0 != --o);
						return a <= e.lookahead ? a : e.lookahead;
					}
					function x(e) {
						var t, n, r, i, l, c, u, p, f, h, m = e.w_size;
						do {
							if (i = e.window_size - e.lookahead - e.strstart, e.strstart >= m + (m - d)) {
								for (o.arraySet(e.window, e.window, m, m, 0), e.match_start -= m, e.strstart -= m, e.block_start -= m, t = n = e.hash_size; r = e.head[--t], e.head[t] = m <= r ? r - m : 0, --n;);
								for (t = n = m; r = e.prev[--t], e.prev[t] = m <= r ? r - m : 0, --n;);
								i += m;
							}
							if (0 === e.strm.avail_in) break;
							if (c = e.strm, u = e.window, p = e.strstart + e.lookahead, h = void 0, (f = i) < (h = c.avail_in) && (h = f), n = 0 === h ? 0 : (c.avail_in -= h, o.arraySet(u, c.input, c.next_in, h, p), 1 === c.state.wrap ? c.adler = a(c.adler, u, h, p) : 2 === c.state.wrap && (c.adler = s(c.adler, u, h, p)), c.next_in += h, c.total_in += h, h), e.lookahead += n, e.lookahead + e.insert >= 3) for (l = e.strstart - e.insert, e.ins_h = e.window[l], e.ins_h = (e.ins_h << e.hash_shift ^ e.window[l + 1]) & e.hash_mask; e.insert && (e.ins_h = (e.ins_h << e.hash_shift ^ e.window[l + 3 - 1]) & e.hash_mask, e.prev[l & e.w_mask] = e.head[e.ins_h], e.head[e.ins_h] = l, l++, e.insert--, !(e.lookahead + e.insert < 3)););
						} while (e.lookahead < d && 0 !== e.strm.avail_in);
					}
					function k(e, t) {
						for (var n, r;;) {
							if (e.lookahead < d) {
								if (x(e), e.lookahead < d && 0 === t) return 1;
								if (0 === e.lookahead) break;
							}
							if (n = 0, e.lookahead >= 3 && (e.ins_h = (e.ins_h << e.hash_shift ^ e.window[e.strstart + 3 - 1]) & e.hash_mask, n = e.prev[e.strstart & e.w_mask] = e.head[e.ins_h], e.head[e.ins_h] = e.strstart), 0 !== n && e.strstart - n <= e.w_size - d && (e.match_length = y(e, n)), e.match_length >= 3) if (r = i._tr_tally(e, e.strstart - e.match_start, e.match_length - 3), e.lookahead -= e.match_length, e.match_length <= e.max_lazy_match && e.lookahead >= 3) {
								for (e.match_length--; e.strstart++, e.ins_h = (e.ins_h << e.hash_shift ^ e.window[e.strstart + 3 - 1]) & e.hash_mask, n = e.prev[e.strstart & e.w_mask] = e.head[e.ins_h], e.head[e.ins_h] = e.strstart, 0 != --e.match_length;);
								e.strstart++;
							} else e.strstart += e.match_length, e.match_length = 0, e.ins_h = e.window[e.strstart], e.ins_h = (e.ins_h << e.hash_shift ^ e.window[e.strstart + 1]) & e.hash_mask;
							else r = i._tr_tally(e, 0, e.window[e.strstart]), e.lookahead--, e.strstart++;
							if (r && (w(e, !1), 0 === e.strm.avail_out)) return 1;
						}
						return e.insert = e.strstart < 2 ? e.strstart : 2, 4 === t ? (w(e, !0), 0 === e.strm.avail_out ? 3 : 4) : e.last_lit && (w(e, !1), 0 === e.strm.avail_out) ? 1 : 2;
					}
					function S(e, t) {
						for (var n, r, o;;) {
							if (e.lookahead < d) {
								if (x(e), e.lookahead < d && 0 === t) return 1;
								if (0 === e.lookahead) break;
							}
							if (n = 0, e.lookahead >= 3 && (e.ins_h = (e.ins_h << e.hash_shift ^ e.window[e.strstart + 3 - 1]) & e.hash_mask, n = e.prev[e.strstart & e.w_mask] = e.head[e.ins_h], e.head[e.ins_h] = e.strstart), e.prev_length = e.match_length, e.prev_match = e.match_start, e.match_length = 2, 0 !== n && e.prev_length < e.max_lazy_match && e.strstart - n <= e.w_size - d && (e.match_length = y(e, n), e.match_length <= 5 && (1 === e.strategy || 3 === e.match_length && 4096 < e.strstart - e.match_start) && (e.match_length = 2)), e.prev_length >= 3 && e.match_length <= e.prev_length) {
								for (o = e.strstart + e.lookahead - 3, r = i._tr_tally(e, e.strstart - 1 - e.prev_match, e.prev_length - 3), e.lookahead -= e.prev_length - 1, e.prev_length -= 2; ++e.strstart <= o && (e.ins_h = (e.ins_h << e.hash_shift ^ e.window[e.strstart + 3 - 1]) & e.hash_mask, n = e.prev[e.strstart & e.w_mask] = e.head[e.ins_h], e.head[e.ins_h] = e.strstart), 0 != --e.prev_length;);
								if (e.match_available = 0, e.match_length = 2, e.strstart++, r && (w(e, !1), 0 === e.strm.avail_out)) return 1;
							} else if (e.match_available) {
								if ((r = i._tr_tally(e, 0, e.window[e.strstart - 1])) && w(e, !1), e.strstart++, e.lookahead--, 0 === e.strm.avail_out) return 1;
							} else e.match_available = 1, e.strstart++, e.lookahead--;
						}
						return e.match_available && (r = i._tr_tally(e, 0, e.window[e.strstart - 1]), e.match_available = 0), e.insert = e.strstart < 2 ? e.strstart : 2, 4 === t ? (w(e, !0), 0 === e.strm.avail_out ? 3 : 4) : e.last_lit && (w(e, !1), 0 === e.strm.avail_out) ? 1 : 2;
					}
					function N(e, t, n, r, o) {
						this.good_length = e, this.max_lazy = t, this.nice_length = n, this.max_chain = r, this.func = o;
					}
					function E() {
						this.strm = null, this.status = 0, this.pending_buf = null, this.pending_buf_size = 0, this.pending_out = 0, this.pending = 0, this.wrap = 0, this.gzhead = null, this.gzindex = 0, this.method = 8, this.last_flush = -1, this.w_size = 0, this.w_bits = 0, this.w_mask = 0, this.window = null, this.window_size = 0, this.prev = null, this.head = null, this.ins_h = 0, this.hash_size = 0, this.hash_bits = 0, this.hash_mask = 0, this.hash_shift = 0, this.block_start = 0, this.match_length = 0, this.prev_match = 0, this.match_available = 0, this.strstart = 0, this.match_start = 0, this.lookahead = 0, this.prev_length = 0, this.max_chain_length = 0, this.max_lazy_match = 0, this.level = 0, this.strategy = 0, this.good_match = 0, this.nice_match = 0, this.dyn_ltree = new o.Buf16(1146), this.dyn_dtree = new o.Buf16(122), this.bl_tree = new o.Buf16(78), m(this.dyn_ltree), m(this.dyn_dtree), m(this.bl_tree), this.l_desc = null, this.d_desc = null, this.bl_desc = null, this.bl_count = new o.Buf16(16), this.heap = new o.Buf16(573), m(this.heap), this.heap_len = 0, this.heap_max = 0, this.depth = new o.Buf16(573), m(this.depth), this.l_buf = 0, this.lit_bufsize = 0, this.last_lit = 0, this.d_buf = 0, this.opt_len = 0, this.static_len = 0, this.matches = 0, this.insert = 0, this.bi_buf = 0, this.bi_valid = 0;
					}
					function I(e) {
						var t;
						return e && e.state ? (e.total_in = e.total_out = 0, e.data_type = 2, (t = e.state).pending = 0, t.pending_out = 0, t.wrap < 0 && (t.wrap = -t.wrap), t.status = t.wrap ? 42 : p, e.adler = 2 === t.wrap ? 0 : 1, t.last_flush = 0, i._tr_init(t), 0) : f(e, c);
					}
					function T(e) {
						var t = I(e);
						return 0 === t && function(e) {
							e.window_size = 2 * e.w_size, m(e.head), e.max_lazy_match = r[e.level].max_lazy, e.good_match = r[e.level].good_length, e.nice_match = r[e.level].nice_length, e.max_chain_length = r[e.level].max_chain, e.strstart = 0, e.block_start = 0, e.lookahead = 0, e.insert = 0, e.match_length = e.prev_length = 2, e.match_available = 0, e.ins_h = 0;
						}(e.state), t;
					}
					function C(e, t, n, r, i, a) {
						if (!e) return c;
						var s = 1;
						if (-1 === t && (t = 6), r < 0 ? (s = 0, r = -r) : 15 < r && (s = 2, r -= 16), i < 1 || 9 < i || 8 !== n || r < 8 || 15 < r || t < 0 || 9 < t || a < 0 || 4 < a) return f(e, c);
						8 === r && (r = 9);
						var l = new E();
						return (e.state = l).strm = e, l.wrap = s, l.gzhead = null, l.w_bits = r, l.w_size = 1 << l.w_bits, l.w_mask = l.w_size - 1, l.hash_bits = i + 7, l.hash_size = 1 << l.hash_bits, l.hash_mask = l.hash_size - 1, l.hash_shift = ~~((l.hash_bits + 3 - 1) / 3), l.window = new o.Buf8(2 * l.w_size), l.head = new o.Buf16(l.hash_size), l.prev = new o.Buf16(l.w_size), l.lit_bufsize = 1 << i + 6, l.pending_buf_size = 4 * l.lit_bufsize, l.pending_buf = new o.Buf8(l.pending_buf_size), l.d_buf = 1 * l.lit_bufsize, l.l_buf = 3 * l.lit_bufsize, l.level = t, l.strategy = a, l.method = n, T(e);
					}
					r = [
						new N(0, 0, 0, 0, function(e, t) {
							var n = 65535;
							for (n > e.pending_buf_size - 5 && (n = e.pending_buf_size - 5);;) {
								if (e.lookahead <= 1) {
									if (x(e), 0 === e.lookahead && 0 === t) return 1;
									if (0 === e.lookahead) break;
								}
								e.strstart += e.lookahead, e.lookahead = 0;
								var r = e.block_start + n;
								if ((0 === e.strstart || e.strstart >= r) && (e.lookahead = e.strstart - r, e.strstart = r, w(e, !1), 0 === e.strm.avail_out)) return 1;
								if (e.strstart - e.block_start >= e.w_size - d && (w(e, !1), 0 === e.strm.avail_out)) return 1;
							}
							return e.insert = 0, 4 === t ? (w(e, !0), 0 === e.strm.avail_out ? 3 : 4) : (e.strstart > e.block_start && (w(e, !1), e.strm.avail_out), 1);
						}),
						new N(4, 4, 8, 4, k),
						new N(4, 5, 16, 8, k),
						new N(4, 6, 32, 32, k),
						new N(4, 4, 16, 16, S),
						new N(8, 16, 32, 32, S),
						new N(8, 16, 128, 128, S),
						new N(8, 32, 128, 256, S),
						new N(32, 128, 258, 1024, S),
						new N(32, 258, 258, 4096, S)
					], n.deflateInit = function(e, t) {
						return C(e, t, 8, 15, 8, 0);
					}, n.deflateInit2 = C, n.deflateReset = T, n.deflateResetKeep = I, n.deflateSetHeader = function(e, t) {
						return e && e.state ? 2 !== e.state.wrap ? c : (e.state.gzhead = t, 0) : c;
					}, n.deflate = function(e, t) {
						var n, o, a, l;
						if (!e || !e.state || 5 < t || t < 0) return e ? f(e, c) : c;
						if (o = e.state, !e.output || !e.input && 0 !== e.avail_in || 666 === o.status && 4 !== t) return f(e, 0 === e.avail_out ? -5 : c);
						if (o.strm = e, n = o.last_flush, o.last_flush = t, 42 === o.status) if (2 === o.wrap) e.adler = 0, b(o, 31), b(o, 139), b(o, 8), o.gzhead ? (b(o, (o.gzhead.text ? 1 : 0) + (o.gzhead.hcrc ? 2 : 0) + (o.gzhead.extra ? 4 : 0) + (o.gzhead.name ? 8 : 0) + (o.gzhead.comment ? 16 : 0)), b(o, 255 & o.gzhead.time), b(o, o.gzhead.time >> 8 & 255), b(o, o.gzhead.time >> 16 & 255), b(o, o.gzhead.time >> 24 & 255), b(o, 9 === o.level ? 2 : 2 <= o.strategy || o.level < 2 ? 4 : 0), b(o, 255 & o.gzhead.os), o.gzhead.extra && o.gzhead.extra.length && (b(o, 255 & o.gzhead.extra.length), b(o, o.gzhead.extra.length >> 8 & 255)), o.gzhead.hcrc && (e.adler = s(e.adler, o.pending_buf, o.pending, 0)), o.gzindex = 0, o.status = 69) : (b(o, 0), b(o, 0), b(o, 0), b(o, 0), b(o, 0), b(o, 9 === o.level ? 2 : 2 <= o.strategy || o.level < 2 ? 4 : 0), b(o, 3), o.status = p);
						else {
							var d = 8 + (o.w_bits - 8 << 4) << 8;
							d |= (2 <= o.strategy || o.level < 2 ? 0 : o.level < 6 ? 1 : 6 === o.level ? 2 : 3) << 6, 0 !== o.strstart && (d |= 32), d += 31 - d % 31, o.status = p, v(o, d), 0 !== o.strstart && (v(o, e.adler >>> 16), v(o, 65535 & e.adler)), e.adler = 1;
						}
						if (69 === o.status) if (o.gzhead.extra) {
							for (a = o.pending; o.gzindex < (65535 & o.gzhead.extra.length) && (o.pending !== o.pending_buf_size || (o.gzhead.hcrc && o.pending > a && (e.adler = s(e.adler, o.pending_buf, o.pending - a, a)), g(e), a = o.pending, o.pending !== o.pending_buf_size));) b(o, 255 & o.gzhead.extra[o.gzindex]), o.gzindex++;
							o.gzhead.hcrc && o.pending > a && (e.adler = s(e.adler, o.pending_buf, o.pending - a, a)), o.gzindex === o.gzhead.extra.length && (o.gzindex = 0, o.status = 73);
						} else o.status = 73;
						if (73 === o.status) if (o.gzhead.name) {
							a = o.pending;
							do {
								if (o.pending === o.pending_buf_size && (o.gzhead.hcrc && o.pending > a && (e.adler = s(e.adler, o.pending_buf, o.pending - a, a)), g(e), a = o.pending, o.pending === o.pending_buf_size)) {
									l = 1;
									break;
								}
								l = o.gzindex < o.gzhead.name.length ? 255 & o.gzhead.name.charCodeAt(o.gzindex++) : 0, b(o, l);
							} while (0 !== l);
							o.gzhead.hcrc && o.pending > a && (e.adler = s(e.adler, o.pending_buf, o.pending - a, a)), 0 === l && (o.gzindex = 0, o.status = 91);
						} else o.status = 91;
						if (91 === o.status) if (o.gzhead.comment) {
							a = o.pending;
							do {
								if (o.pending === o.pending_buf_size && (o.gzhead.hcrc && o.pending > a && (e.adler = s(e.adler, o.pending_buf, o.pending - a, a)), g(e), a = o.pending, o.pending === o.pending_buf_size)) {
									l = 1;
									break;
								}
								l = o.gzindex < o.gzhead.comment.length ? 255 & o.gzhead.comment.charCodeAt(o.gzindex++) : 0, b(o, l);
							} while (0 !== l);
							o.gzhead.hcrc && o.pending > a && (e.adler = s(e.adler, o.pending_buf, o.pending - a, a)), 0 === l && (o.status = 103);
						} else o.status = 103;
						if (103 === o.status && (o.gzhead.hcrc ? (o.pending + 2 > o.pending_buf_size && g(e), o.pending + 2 <= o.pending_buf_size && (b(o, 255 & e.adler), b(o, e.adler >> 8 & 255), e.adler = 0, o.status = p)) : o.status = p), 0 !== o.pending) {
							if (g(e), 0 === e.avail_out) return o.last_flush = -1, 0;
						} else if (0 === e.avail_in && h(t) <= h(n) && 4 !== t) return f(e, -5);
						if (666 === o.status && 0 !== e.avail_in) return f(e, -5);
						if (0 !== e.avail_in || 0 !== o.lookahead || 0 !== t && 666 !== o.status) {
							var y = 2 === o.strategy ? function(e, t) {
								for (var n;;) {
									if (0 === e.lookahead && (x(e), 0 === e.lookahead)) {
										if (0 === t) return 1;
										break;
									}
									if (e.match_length = 0, n = i._tr_tally(e, 0, e.window[e.strstart]), e.lookahead--, e.strstart++, n && (w(e, !1), 0 === e.strm.avail_out)) return 1;
								}
								return e.insert = 0, 4 === t ? (w(e, !0), 0 === e.strm.avail_out ? 3 : 4) : e.last_lit && (w(e, !1), 0 === e.strm.avail_out) ? 1 : 2;
							}(o, t) : 3 === o.strategy ? function(e, t) {
								for (var n, r, o, a, s = e.window;;) {
									if (e.lookahead <= u) {
										if (x(e), e.lookahead <= u && 0 === t) return 1;
										if (0 === e.lookahead) break;
									}
									if (e.match_length = 0, e.lookahead >= 3 && 0 < e.strstart && (r = s[o = e.strstart - 1]) === s[++o] && r === s[++o] && r === s[++o]) {
										a = e.strstart + u;
										do										;
while (r === s[++o] && r === s[++o] && r === s[++o] && r === s[++o] && r === s[++o] && r === s[++o] && r === s[++o] && r === s[++o] && o < a);
										e.match_length = u - (a - o), e.match_length > e.lookahead && (e.match_length = e.lookahead);
									}
									if (e.match_length >= 3 ? (n = i._tr_tally(e, 1, e.match_length - 3), e.lookahead -= e.match_length, e.strstart += e.match_length, e.match_length = 0) : (n = i._tr_tally(e, 0, e.window[e.strstart]), e.lookahead--, e.strstart++), n && (w(e, !1), 0 === e.strm.avail_out)) return 1;
								}
								return e.insert = 0, 4 === t ? (w(e, !0), 0 === e.strm.avail_out ? 3 : 4) : e.last_lit && (w(e, !1), 0 === e.strm.avail_out) ? 1 : 2;
							}(o, t) : r[o.level].func(o, t);
							if (3 !== y && 4 !== y || (o.status = 666), 1 === y || 3 === y) return 0 === e.avail_out && (o.last_flush = -1), 0;
							if (2 === y && (1 === t ? i._tr_align(o) : 5 !== t && (i._tr_stored_block(o, 0, 0, !1), 3 === t && (m(o.head), 0 === o.lookahead && (o.strstart = 0, o.block_start = 0, o.insert = 0))), g(e), 0 === e.avail_out)) return o.last_flush = -1, 0;
						}
						return 4 !== t ? 0 : o.wrap <= 0 ? 1 : (2 === o.wrap ? (b(o, 255 & e.adler), b(o, e.adler >> 8 & 255), b(o, e.adler >> 16 & 255), b(o, e.adler >> 24 & 255), b(o, 255 & e.total_in), b(o, e.total_in >> 8 & 255), b(o, e.total_in >> 16 & 255), b(o, e.total_in >> 24 & 255)) : (v(o, e.adler >>> 16), v(o, 65535 & e.adler)), g(e), 0 < o.wrap && (o.wrap = -o.wrap), 0 !== o.pending ? 0 : 1);
					}, n.deflateEnd = function(e) {
						var t;
						return e && e.state ? 42 !== (t = e.state.status) && 69 !== t && 73 !== t && 91 !== t && 103 !== t && t !== p && 666 !== t ? f(e, c) : (e.state = null, t === p ? f(e, -3) : 0) : c;
					}, n.deflateSetDictionary = function(e, t) {
						var n, r, i, s, l, u, d, p, f = t.length;
						if (!e || !e.state) return c;
						if (2 === (s = (n = e.state).wrap) || 1 === s && 42 !== n.status || n.lookahead) return c;
						for (1 === s && (e.adler = a(e.adler, t, f, 0)), n.wrap = 0, f >= n.w_size && (0 === s && (m(n.head), n.strstart = 0, n.block_start = 0, n.insert = 0), p = new o.Buf8(n.w_size), o.arraySet(p, t, f - n.w_size, n.w_size, 0), t = p, f = n.w_size), l = e.avail_in, u = e.next_in, d = e.input, e.avail_in = f, e.next_in = 0, e.input = t, x(n); n.lookahead >= 3;) {
							for (r = n.strstart, i = n.lookahead - 2; n.ins_h = (n.ins_h << n.hash_shift ^ n.window[r + 3 - 1]) & n.hash_mask, n.prev[r & n.w_mask] = n.head[n.ins_h], n.head[n.ins_h] = r, r++, --i;);
							n.strstart = r, n.lookahead = 2, x(n);
						}
						return n.strstart += n.lookahead, n.block_start = n.strstart, n.insert = n.lookahead, n.lookahead = 0, n.match_length = n.prev_length = 2, n.match_available = 0, e.next_in = u, e.input = d, e.avail_in = l, n.wrap = s, 0;
					}, n.deflateInfo = "pako deflate (from Nodeca project)";
				}, {
					"../utils/common": 41,
					"./adler32": 43,
					"./crc32": 45,
					"./messages": 51,
					"./trees": 52
				}],
				47: [function(e, t, n) {
					"use strict";
					t.exports = function() {
						this.text = 0, this.time = 0, this.xflags = 0, this.os = 0, this.extra = null, this.extra_len = 0, this.name = "", this.comment = "", this.hcrc = 0, this.done = !1;
					};
				}, {}],
				48: [function(e, t, n) {
					"use strict";
					t.exports = function(e, t) {
						var n, r, o, i, a, s, l, c, u, d, p, f, h, m, g, w, b, v, y, x, k, S, N = e.state, E = e.next_in, I = e.input;
						n = E + (e.avail_in - 5), r = e.next_out, S = e.output, o = r - (t - e.avail_out), i = r + (e.avail_out - 257), a = N.dmax, s = N.wsize, l = N.whave, c = N.wnext, u = N.window, d = N.hold, p = N.bits, f = N.lencode, h = N.distcode, m = (1 << N.lenbits) - 1, g = (1 << N.distbits) - 1;
						e: do {
							p < 15 && (d += I[E++] << p, p += 8, d += I[E++] << p, p += 8), w = f[d & m];
							t: for (;;) {
								if (d >>>= b = w >>> 24, p -= b, 0 == (b = w >>> 16 & 255)) S[r++] = 65535 & w;
								else {
									if (!(16 & b)) {
										if (!(64 & b)) {
											w = f[(65535 & w) + (d & (1 << b) - 1)];
											continue t;
										}
										if (32 & b) {
											N.mode = 12;
											break e;
										}
										e.msg = "invalid literal/length code", N.mode = 30;
										break e;
									}
									v = 65535 & w, (b &= 15) && (p < b && (d += I[E++] << p, p += 8), v += d & (1 << b) - 1, d >>>= b, p -= b), p < 15 && (d += I[E++] << p, p += 8, d += I[E++] << p, p += 8), w = h[d & g];
									n: for (;;) {
										if (d >>>= b = w >>> 24, p -= b, !(16 & (b = w >>> 16 & 255))) {
											if (!(64 & b)) {
												w = h[(65535 & w) + (d & (1 << b) - 1)];
												continue n;
											}
											e.msg = "invalid distance code", N.mode = 30;
											break e;
										}
										if (y = 65535 & w, p < (b &= 15) && (d += I[E++] << p, (p += 8) < b && (d += I[E++] << p, p += 8)), a < (y += d & (1 << b) - 1)) {
											e.msg = "invalid distance too far back", N.mode = 30;
											break e;
										}
										if (d >>>= b, p -= b, (b = r - o) < y) {
											if (l < (b = y - b) && N.sane) {
												e.msg = "invalid distance too far back", N.mode = 30;
												break e;
											}
											if (k = u, (x = 0) === c) {
												if (x += s - b, b < v) {
													for (v -= b; S[r++] = u[x++], --b;);
													x = r - y, k = S;
												}
											} else if (c < b) {
												if (x += s + c - b, (b -= c) < v) {
													for (v -= b; S[r++] = u[x++], --b;);
													if (x = 0, c < v) {
														for (v -= b = c; S[r++] = u[x++], --b;);
														x = r - y, k = S;
													}
												}
											} else if (x += c - b, b < v) {
												for (v -= b; S[r++] = u[x++], --b;);
												x = r - y, k = S;
											}
											for (; 2 < v;) S[r++] = k[x++], S[r++] = k[x++], S[r++] = k[x++], v -= 3;
											v && (S[r++] = k[x++], 1 < v && (S[r++] = k[x++]));
										} else {
											for (x = r - y; S[r++] = S[x++], S[r++] = S[x++], S[r++] = S[x++], 2 < (v -= 3););
											v && (S[r++] = S[x++], 1 < v && (S[r++] = S[x++]));
										}
										break;
									}
								}
								break;
							}
						} while (E < n && r < i);
						E -= v = p >> 3, d &= (1 << (p -= v << 3)) - 1, e.next_in = E, e.next_out = r, e.avail_in = E < n ? n - E + 5 : 5 - (E - n), e.avail_out = r < i ? i - r + 257 : 257 - (r - i), N.hold = d, N.bits = p;
					};
				}, {}],
				49: [function(e, t, n) {
					"use strict";
					var r = e("../utils/common"), o = e("./adler32"), i = e("./crc32"), a = e("./inffast"), s = e("./inftrees"), l = -2;
					function c(e) {
						return (e >>> 24 & 255) + (e >>> 8 & 65280) + ((65280 & e) << 8) + ((255 & e) << 24);
					}
					function u() {
						this.mode = 0, this.last = !1, this.wrap = 0, this.havedict = !1, this.flags = 0, this.dmax = 0, this.check = 0, this.total = 0, this.head = null, this.wbits = 0, this.wsize = 0, this.whave = 0, this.wnext = 0, this.window = null, this.hold = 0, this.bits = 0, this.length = 0, this.offset = 0, this.extra = 0, this.lencode = null, this.distcode = null, this.lenbits = 0, this.distbits = 0, this.ncode = 0, this.nlen = 0, this.ndist = 0, this.have = 0, this.next = null, this.lens = new r.Buf16(320), this.work = new r.Buf16(288), this.lendyn = null, this.distdyn = null, this.sane = 0, this.back = 0, this.was = 0;
					}
					function d(e) {
						var t;
						return e && e.state ? (t = e.state, e.total_in = e.total_out = t.total = 0, e.msg = "", t.wrap && (e.adler = 1 & t.wrap), t.mode = 1, t.last = 0, t.havedict = 0, t.dmax = 32768, t.head = null, t.hold = 0, t.bits = 0, t.lencode = t.lendyn = new r.Buf32(852), t.distcode = t.distdyn = new r.Buf32(592), t.sane = 1, t.back = -1, 0) : l;
					}
					function p(e) {
						var t;
						return e && e.state ? ((t = e.state).wsize = 0, t.whave = 0, t.wnext = 0, d(e)) : l;
					}
					function f(e, t) {
						var n, r;
						return e && e.state ? (r = e.state, t < 0 ? (n = 0, t = -t) : (n = 1 + (t >> 4), t < 48 && (t &= 15)), t && (t < 8 || 15 < t) ? l : (null !== r.window && r.wbits !== t && (r.window = null), r.wrap = n, r.wbits = t, p(e))) : l;
					}
					function h(e, t) {
						var n, r;
						return e ? (r = new u(), (e.state = r).window = null, 0 !== (n = f(e, t)) && (e.state = null), n) : l;
					}
					var m, g, w = !0;
					function b(e) {
						if (w) {
							var t;
							for (m = new r.Buf32(512), g = new r.Buf32(32), t = 0; t < 144;) e.lens[t++] = 8;
							for (; t < 256;) e.lens[t++] = 9;
							for (; t < 280;) e.lens[t++] = 7;
							for (; t < 288;) e.lens[t++] = 8;
							for (s(1, e.lens, 0, 288, m, 0, e.work, { bits: 9 }), t = 0; t < 32;) e.lens[t++] = 5;
							s(2, e.lens, 0, 32, g, 0, e.work, { bits: 5 }), w = !1;
						}
						e.lencode = m, e.lenbits = 9, e.distcode = g, e.distbits = 5;
					}
					function v(e, t, n, o) {
						var i, a = e.state;
						return null === a.window && (a.wsize = 1 << a.wbits, a.wnext = 0, a.whave = 0, a.window = new r.Buf8(a.wsize)), o >= a.wsize ? (r.arraySet(a.window, t, n - a.wsize, a.wsize, 0), a.wnext = 0, a.whave = a.wsize) : (o < (i = a.wsize - a.wnext) && (i = o), r.arraySet(a.window, t, n - o, i, a.wnext), (o -= i) ? (r.arraySet(a.window, t, n - o, o, 0), a.wnext = o, a.whave = a.wsize) : (a.wnext += i, a.wnext === a.wsize && (a.wnext = 0), a.whave < a.wsize && (a.whave += i))), 0;
					}
					n.inflateReset = p, n.inflateReset2 = f, n.inflateResetKeep = d, n.inflateInit = function(e) {
						return h(e, 15);
					}, n.inflateInit2 = h, n.inflate = function(e, t) {
						var n, u, d, p, f, h, m, g, w, y, x, k, S, N, E, I, T, C, $, A, _, P, R, M, D = 0, L = new r.Buf8(4), O = [
							16,
							17,
							18,
							0,
							8,
							7,
							9,
							6,
							10,
							5,
							11,
							4,
							12,
							3,
							13,
							2,
							14,
							1,
							15
						];
						if (!e || !e.state || !e.output || !e.input && 0 !== e.avail_in) return l;
						12 === (n = e.state).mode && (n.mode = 13), f = e.next_out, d = e.output, m = e.avail_out, p = e.next_in, u = e.input, h = e.avail_in, g = n.hold, w = n.bits, y = h, x = m, P = 0;
						e: for (;;) switch (n.mode) {
							case 1:
								if (0 === n.wrap) {
									n.mode = 13;
									break;
								}
								for (; w < 16;) {
									if (0 === h) break e;
									h--, g += u[p++] << w, w += 8;
								}
								if (2 & n.wrap && 35615 === g) {
									L[n.check = 0] = 255 & g, L[1] = g >>> 8 & 255, n.check = i(n.check, L, 2, 0), w = g = 0, n.mode = 2;
									break;
								}
								if (n.flags = 0, n.head && (n.head.done = !1), !(1 & n.wrap) || (((255 & g) << 8) + (g >> 8)) % 31) {
									e.msg = "incorrect header check", n.mode = 30;
									break;
								}
								if (8 != (15 & g)) {
									e.msg = "unknown compression method", n.mode = 30;
									break;
								}
								if (w -= 4, _ = 8 + (15 & (g >>>= 4)), 0 === n.wbits) n.wbits = _;
								else if (_ > n.wbits) {
									e.msg = "invalid window size", n.mode = 30;
									break;
								}
								n.dmax = 1 << _, e.adler = n.check = 1, n.mode = 512 & g ? 10 : 12, w = g = 0;
								break;
							case 2:
								for (; w < 16;) {
									if (0 === h) break e;
									h--, g += u[p++] << w, w += 8;
								}
								if (n.flags = g, 8 != (255 & n.flags)) {
									e.msg = "unknown compression method", n.mode = 30;
									break;
								}
								if (57344 & n.flags) {
									e.msg = "unknown header flags set", n.mode = 30;
									break;
								}
								n.head && (n.head.text = g >> 8 & 1), 512 & n.flags && (L[0] = 255 & g, L[1] = g >>> 8 & 255, n.check = i(n.check, L, 2, 0)), w = g = 0, n.mode = 3;
							case 3:
								for (; w < 32;) {
									if (0 === h) break e;
									h--, g += u[p++] << w, w += 8;
								}
								n.head && (n.head.time = g), 512 & n.flags && (L[0] = 255 & g, L[1] = g >>> 8 & 255, L[2] = g >>> 16 & 255, L[3] = g >>> 24 & 255, n.check = i(n.check, L, 4, 0)), w = g = 0, n.mode = 4;
							case 4:
								for (; w < 16;) {
									if (0 === h) break e;
									h--, g += u[p++] << w, w += 8;
								}
								n.head && (n.head.xflags = 255 & g, n.head.os = g >> 8), 512 & n.flags && (L[0] = 255 & g, L[1] = g >>> 8 & 255, n.check = i(n.check, L, 2, 0)), w = g = 0, n.mode = 5;
							case 5:
								if (1024 & n.flags) {
									for (; w < 16;) {
										if (0 === h) break e;
										h--, g += u[p++] << w, w += 8;
									}
									n.length = g, n.head && (n.head.extra_len = g), 512 & n.flags && (L[0] = 255 & g, L[1] = g >>> 8 & 255, n.check = i(n.check, L, 2, 0)), w = g = 0;
								} else n.head && (n.head.extra = null);
								n.mode = 6;
							case 6:
								if (1024 & n.flags && (h < (k = n.length) && (k = h), k && (n.head && (_ = n.head.extra_len - n.length, n.head.extra || (n.head.extra = new Array(n.head.extra_len)), r.arraySet(n.head.extra, u, p, k, _)), 512 & n.flags && (n.check = i(n.check, u, k, p)), h -= k, p += k, n.length -= k), n.length)) break e;
								n.length = 0, n.mode = 7;
							case 7:
								if (2048 & n.flags) {
									if (0 === h) break e;
									for (k = 0; _ = u[p + k++], n.head && _ && n.length < 65536 && (n.head.name += String.fromCharCode(_)), _ && k < h;);
									if (512 & n.flags && (n.check = i(n.check, u, k, p)), h -= k, p += k, _) break e;
								} else n.head && (n.head.name = null);
								n.length = 0, n.mode = 8;
							case 8:
								if (4096 & n.flags) {
									if (0 === h) break e;
									for (k = 0; _ = u[p + k++], n.head && _ && n.length < 65536 && (n.head.comment += String.fromCharCode(_)), _ && k < h;);
									if (512 & n.flags && (n.check = i(n.check, u, k, p)), h -= k, p += k, _) break e;
								} else n.head && (n.head.comment = null);
								n.mode = 9;
							case 9:
								if (512 & n.flags) {
									for (; w < 16;) {
										if (0 === h) break e;
										h--, g += u[p++] << w, w += 8;
									}
									if (g !== (65535 & n.check)) {
										e.msg = "header crc mismatch", n.mode = 30;
										break;
									}
									w = g = 0;
								}
								n.head && (n.head.hcrc = n.flags >> 9 & 1, n.head.done = !0), e.adler = n.check = 0, n.mode = 12;
								break;
							case 10:
								for (; w < 32;) {
									if (0 === h) break e;
									h--, g += u[p++] << w, w += 8;
								}
								e.adler = n.check = c(g), w = g = 0, n.mode = 11;
							case 11:
								if (0 === n.havedict) return e.next_out = f, e.avail_out = m, e.next_in = p, e.avail_in = h, n.hold = g, n.bits = w, 2;
								e.adler = n.check = 1, n.mode = 12;
							case 12: if (5 === t || 6 === t) break e;
							case 13:
								if (n.last) {
									g >>>= 7 & w, w -= 7 & w, n.mode = 27;
									break;
								}
								for (; w < 3;) {
									if (0 === h) break e;
									h--, g += u[p++] << w, w += 8;
								}
								switch (n.last = 1 & g, w -= 1, 3 & (g >>>= 1)) {
									case 0:
										n.mode = 14;
										break;
									case 1:
										if (b(n), n.mode = 20, 6 !== t) break;
										g >>>= 2, w -= 2;
										break e;
									case 2:
										n.mode = 17;
										break;
									case 3: e.msg = "invalid block type", n.mode = 30;
								}
								g >>>= 2, w -= 2;
								break;
							case 14:
								for (g >>>= 7 & w, w -= 7 & w; w < 32;) {
									if (0 === h) break e;
									h--, g += u[p++] << w, w += 8;
								}
								if ((65535 & g) != (g >>> 16 ^ 65535)) {
									e.msg = "invalid stored block lengths", n.mode = 30;
									break;
								}
								if (n.length = 65535 & g, w = g = 0, n.mode = 15, 6 === t) break e;
							case 15: n.mode = 16;
							case 16:
								if (k = n.length) {
									if (h < k && (k = h), m < k && (k = m), 0 === k) break e;
									r.arraySet(d, u, p, k, f), h -= k, p += k, m -= k, f += k, n.length -= k;
									break;
								}
								n.mode = 12;
								break;
							case 17:
								for (; w < 14;) {
									if (0 === h) break e;
									h--, g += u[p++] << w, w += 8;
								}
								if (n.nlen = 257 + (31 & g), g >>>= 5, w -= 5, n.ndist = 1 + (31 & g), g >>>= 5, w -= 5, n.ncode = 4 + (15 & g), g >>>= 4, w -= 4, 286 < n.nlen || 30 < n.ndist) {
									e.msg = "too many length or distance symbols", n.mode = 30;
									break;
								}
								n.have = 0, n.mode = 18;
							case 18:
								for (; n.have < n.ncode;) {
									for (; w < 3;) {
										if (0 === h) break e;
										h--, g += u[p++] << w, w += 8;
									}
									n.lens[O[n.have++]] = 7 & g, g >>>= 3, w -= 3;
								}
								for (; n.have < 19;) n.lens[O[n.have++]] = 0;
								if (n.lencode = n.lendyn, n.lenbits = 7, R = { bits: n.lenbits }, P = s(0, n.lens, 0, 19, n.lencode, 0, n.work, R), n.lenbits = R.bits, P) {
									e.msg = "invalid code lengths set", n.mode = 30;
									break;
								}
								n.have = 0, n.mode = 19;
							case 19:
								for (; n.have < n.nlen + n.ndist;) {
									for (; I = (D = n.lencode[g & (1 << n.lenbits) - 1]) >>> 16 & 255, T = 65535 & D, !((E = D >>> 24) <= w);) {
										if (0 === h) break e;
										h--, g += u[p++] << w, w += 8;
									}
									if (T < 16) g >>>= E, w -= E, n.lens[n.have++] = T;
									else {
										if (16 === T) {
											for (M = E + 2; w < M;) {
												if (0 === h) break e;
												h--, g += u[p++] << w, w += 8;
											}
											if (g >>>= E, w -= E, 0 === n.have) {
												e.msg = "invalid bit length repeat", n.mode = 30;
												break;
											}
											_ = n.lens[n.have - 1], k = 3 + (3 & g), g >>>= 2, w -= 2;
										} else if (17 === T) {
											for (M = E + 3; w < M;) {
												if (0 === h) break e;
												h--, g += u[p++] << w, w += 8;
											}
											w -= E, _ = 0, k = 3 + (7 & (g >>>= E)), g >>>= 3, w -= 3;
										} else {
											for (M = E + 7; w < M;) {
												if (0 === h) break e;
												h--, g += u[p++] << w, w += 8;
											}
											w -= E, _ = 0, k = 11 + (127 & (g >>>= E)), g >>>= 7, w -= 7;
										}
										if (n.have + k > n.nlen + n.ndist) {
											e.msg = "invalid bit length repeat", n.mode = 30;
											break;
										}
										for (; k--;) n.lens[n.have++] = _;
									}
								}
								if (30 === n.mode) break;
								if (0 === n.lens[256]) {
									e.msg = "invalid code -- missing end-of-block", n.mode = 30;
									break;
								}
								if (n.lenbits = 9, R = { bits: n.lenbits }, P = s(1, n.lens, 0, n.nlen, n.lencode, 0, n.work, R), n.lenbits = R.bits, P) {
									e.msg = "invalid literal/lengths set", n.mode = 30;
									break;
								}
								if (n.distbits = 6, n.distcode = n.distdyn, R = { bits: n.distbits }, P = s(2, n.lens, n.nlen, n.ndist, n.distcode, 0, n.work, R), n.distbits = R.bits, P) {
									e.msg = "invalid distances set", n.mode = 30;
									break;
								}
								if (n.mode = 20, 6 === t) break e;
							case 20: n.mode = 21;
							case 21:
								if (6 <= h && 258 <= m) {
									e.next_out = f, e.avail_out = m, e.next_in = p, e.avail_in = h, n.hold = g, n.bits = w, a(e, x), f = e.next_out, d = e.output, m = e.avail_out, p = e.next_in, u = e.input, h = e.avail_in, g = n.hold, w = n.bits, 12 === n.mode && (n.back = -1);
									break;
								}
								for (n.back = 0; I = (D = n.lencode[g & (1 << n.lenbits) - 1]) >>> 16 & 255, T = 65535 & D, !((E = D >>> 24) <= w);) {
									if (0 === h) break e;
									h--, g += u[p++] << w, w += 8;
								}
								if (I && !(240 & I)) {
									for (C = E, $ = I, A = T; I = (D = n.lencode[A + ((g & (1 << C + $) - 1) >> C)]) >>> 16 & 255, T = 65535 & D, !(C + (E = D >>> 24) <= w);) {
										if (0 === h) break e;
										h--, g += u[p++] << w, w += 8;
									}
									g >>>= C, w -= C, n.back += C;
								}
								if (g >>>= E, w -= E, n.back += E, n.length = T, 0 === I) {
									n.mode = 26;
									break;
								}
								if (32 & I) {
									n.back = -1, n.mode = 12;
									break;
								}
								if (64 & I) {
									e.msg = "invalid literal/length code", n.mode = 30;
									break;
								}
								n.extra = 15 & I, n.mode = 22;
							case 22:
								if (n.extra) {
									for (M = n.extra; w < M;) {
										if (0 === h) break e;
										h--, g += u[p++] << w, w += 8;
									}
									n.length += g & (1 << n.extra) - 1, g >>>= n.extra, w -= n.extra, n.back += n.extra;
								}
								n.was = n.length, n.mode = 23;
							case 23:
								for (; I = (D = n.distcode[g & (1 << n.distbits) - 1]) >>> 16 & 255, T = 65535 & D, !((E = D >>> 24) <= w);) {
									if (0 === h) break e;
									h--, g += u[p++] << w, w += 8;
								}
								if (!(240 & I)) {
									for (C = E, $ = I, A = T; I = (D = n.distcode[A + ((g & (1 << C + $) - 1) >> C)]) >>> 16 & 255, T = 65535 & D, !(C + (E = D >>> 24) <= w);) {
										if (0 === h) break e;
										h--, g += u[p++] << w, w += 8;
									}
									g >>>= C, w -= C, n.back += C;
								}
								if (g >>>= E, w -= E, n.back += E, 64 & I) {
									e.msg = "invalid distance code", n.mode = 30;
									break;
								}
								n.offset = T, n.extra = 15 & I, n.mode = 24;
							case 24:
								if (n.extra) {
									for (M = n.extra; w < M;) {
										if (0 === h) break e;
										h--, g += u[p++] << w, w += 8;
									}
									n.offset += g & (1 << n.extra) - 1, g >>>= n.extra, w -= n.extra, n.back += n.extra;
								}
								if (n.offset > n.dmax) {
									e.msg = "invalid distance too far back", n.mode = 30;
									break;
								}
								n.mode = 25;
							case 25:
								if (0 === m) break e;
								if (k = x - m, n.offset > k) {
									if ((k = n.offset - k) > n.whave && n.sane) {
										e.msg = "invalid distance too far back", n.mode = 30;
										break;
									}
									S = k > n.wnext ? (k -= n.wnext, n.wsize - k) : n.wnext - k, k > n.length && (k = n.length), N = n.window;
								} else N = d, S = f - n.offset, k = n.length;
								for (m < k && (k = m), m -= k, n.length -= k; d[f++] = N[S++], --k;);
								0 === n.length && (n.mode = 21);
								break;
							case 26:
								if (0 === m) break e;
								d[f++] = n.length, m--, n.mode = 21;
								break;
							case 27:
								if (n.wrap) {
									for (; w < 32;) {
										if (0 === h) break e;
										h--, g |= u[p++] << w, w += 8;
									}
									if (x -= m, e.total_out += x, n.total += x, x && (e.adler = n.check = n.flags ? i(n.check, d, x, f - x) : o(n.check, d, x, f - x)), x = m, (n.flags ? g : c(g)) !== n.check) {
										e.msg = "incorrect data check", n.mode = 30;
										break;
									}
									w = g = 0;
								}
								n.mode = 28;
							case 28:
								if (n.wrap && n.flags) {
									for (; w < 32;) {
										if (0 === h) break e;
										h--, g += u[p++] << w, w += 8;
									}
									if (g !== (4294967295 & n.total)) {
										e.msg = "incorrect length check", n.mode = 30;
										break;
									}
									w = g = 0;
								}
								n.mode = 29;
							case 29:
								P = 1;
								break e;
							case 30:
								P = -3;
								break e;
							case 31: return -4;
							default: return l;
						}
						return e.next_out = f, e.avail_out = m, e.next_in = p, e.avail_in = h, n.hold = g, n.bits = w, (n.wsize || x !== e.avail_out && n.mode < 30 && (n.mode < 27 || 4 !== t)) && v(e, e.output, e.next_out, x - e.avail_out) ? (n.mode = 31, -4) : (y -= e.avail_in, x -= e.avail_out, e.total_in += y, e.total_out += x, n.total += x, n.wrap && x && (e.adler = n.check = n.flags ? i(n.check, d, x, e.next_out - x) : o(n.check, d, x, e.next_out - x)), e.data_type = n.bits + (n.last ? 64 : 0) + (12 === n.mode ? 128 : 0) + (20 === n.mode || 15 === n.mode ? 256 : 0), (0 == y && 0 === x || 4 === t) && 0 === P && (P = -5), P);
					}, n.inflateEnd = function(e) {
						if (!e || !e.state) return l;
						var t = e.state;
						return t.window && (t.window = null), e.state = null, 0;
					}, n.inflateGetHeader = function(e, t) {
						var n;
						return e && e.state && 2 & (n = e.state).wrap ? ((n.head = t).done = !1, 0) : l;
					}, n.inflateSetDictionary = function(e, t) {
						var n, r = t.length;
						return e && e.state ? 0 !== (n = e.state).wrap && 11 !== n.mode ? l : 11 === n.mode && o(1, t, r, 0) !== n.check ? -3 : v(e, t, r, r) ? (n.mode = 31, -4) : (n.havedict = 1, 0) : l;
					}, n.inflateInfo = "pako inflate (from Nodeca project)";
				}, {
					"../utils/common": 41,
					"./adler32": 43,
					"./crc32": 45,
					"./inffast": 48,
					"./inftrees": 50
				}],
				50: [function(e, t, n) {
					"use strict";
					var r = e("../utils/common"), o = [
						3,
						4,
						5,
						6,
						7,
						8,
						9,
						10,
						11,
						13,
						15,
						17,
						19,
						23,
						27,
						31,
						35,
						43,
						51,
						59,
						67,
						83,
						99,
						115,
						131,
						163,
						195,
						227,
						258,
						0,
						0
					], i = [
						16,
						16,
						16,
						16,
						16,
						16,
						16,
						16,
						17,
						17,
						17,
						17,
						18,
						18,
						18,
						18,
						19,
						19,
						19,
						19,
						20,
						20,
						20,
						20,
						21,
						21,
						21,
						21,
						16,
						72,
						78
					], a = [
						1,
						2,
						3,
						4,
						5,
						7,
						9,
						13,
						17,
						25,
						33,
						49,
						65,
						97,
						129,
						193,
						257,
						385,
						513,
						769,
						1025,
						1537,
						2049,
						3073,
						4097,
						6145,
						8193,
						12289,
						16385,
						24577,
						0,
						0
					], s = [
						16,
						16,
						16,
						16,
						17,
						17,
						18,
						18,
						19,
						19,
						20,
						20,
						21,
						21,
						22,
						22,
						23,
						23,
						24,
						24,
						25,
						25,
						26,
						26,
						27,
						27,
						28,
						28,
						29,
						29,
						64,
						64
					];
					t.exports = function(e, t, n, l, c, u, d, p) {
						var f, h, m, g, w, b, v, y, x, k = p.bits, S = 0, N = 0, E = 0, I = 0, T = 0, C = 0, $ = 0, A = 0, _ = 0, P = 0, R = null, M = 0, D = new r.Buf16(16), L = new r.Buf16(16), O = null, F = 0;
						for (S = 0; S <= 15; S++) D[S] = 0;
						for (N = 0; N < l; N++) D[t[n + N]]++;
						for (T = k, I = 15; 1 <= I && 0 === D[I]; I--);
						if (I < T && (T = I), 0 === I) return c[u++] = 20971520, c[u++] = 20971520, p.bits = 1, 0;
						for (E = 1; E < I && 0 === D[E]; E++);
						for (T < E && (T = E), S = A = 1; S <= 15; S++) if (A <<= 1, (A -= D[S]) < 0) return -1;
						if (0 < A && (0 === e || 1 !== I)) return -1;
						for (L[1] = 0, S = 1; S < 15; S++) L[S + 1] = L[S] + D[S];
						for (N = 0; N < l; N++) 0 !== t[n + N] && (d[L[t[n + N]]++] = N);
						if (b = 0 === e ? (R = O = d, 19) : 1 === e ? (R = o, M -= 257, O = i, F -= 257, 256) : (R = a, O = s, -1), S = E, w = u, $ = N = P = 0, m = -1, g = (_ = 1 << (C = T)) - 1, 1 === e && 852 < _ || 2 === e && 592 < _) return 1;
						for (;;) {
							for (v = S - $, x = d[N] < b ? (y = 0, d[N]) : d[N] > b ? (y = O[F + d[N]], R[M + d[N]]) : (y = 96, 0), f = 1 << S - $, E = h = 1 << C; c[w + (P >> $) + (h -= f)] = v << 24 | y << 16 | x, 0 !== h;);
							for (f = 1 << S - 1; P & f;) f >>= 1;
							if (0 !== f ? (P &= f - 1, P += f) : P = 0, N++, 0 == --D[S]) {
								if (S === I) break;
								S = t[n + d[N]];
							}
							if (T < S && (P & g) !== m) {
								for (0 === $ && ($ = T), w += E, A = 1 << (C = S - $); C + $ < I && !((A -= D[C + $]) <= 0);) C++, A <<= 1;
								if (_ += 1 << C, 1 === e && 852 < _ || 2 === e && 592 < _) return 1;
								c[m = P & g] = T << 24 | C << 16 | w - u;
							}
						}
						return 0 !== P && (c[w + P] = S - $ << 24 | 4194304), p.bits = T, 0;
					};
				}, { "../utils/common": 41 }],
				51: [function(e, t, n) {
					"use strict";
					t.exports = {
						2: "need dictionary",
						1: "stream end",
						0: "",
						"-1": "file error",
						"-2": "stream error",
						"-3": "data error",
						"-4": "insufficient memory",
						"-5": "buffer error",
						"-6": "incompatible version"
					};
				}, {}],
				52: [function(e, t, n) {
					"use strict";
					var r = e("../utils/common");
					function o(e) {
						for (var t = e.length; 0 <= --t;) e[t] = 0;
					}
					var i = 256, a = 286, s = 30, l = 15, c = [
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						1,
						1,
						1,
						1,
						2,
						2,
						2,
						2,
						3,
						3,
						3,
						3,
						4,
						4,
						4,
						4,
						5,
						5,
						5,
						5,
						0
					], u = [
						0,
						0,
						0,
						0,
						1,
						1,
						2,
						2,
						3,
						3,
						4,
						4,
						5,
						5,
						6,
						6,
						7,
						7,
						8,
						8,
						9,
						9,
						10,
						10,
						11,
						11,
						12,
						12,
						13,
						13
					], d = [
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						0,
						2,
						3,
						7
					], p = [
						16,
						17,
						18,
						0,
						8,
						7,
						9,
						6,
						10,
						5,
						11,
						4,
						12,
						3,
						13,
						2,
						14,
						1,
						15
					], f = new Array(576);
					o(f);
					var h = new Array(60);
					o(h);
					var m = new Array(512);
					o(m);
					var g = new Array(256);
					o(g);
					var w = new Array(29);
					o(w);
					var b, v, y, x = new Array(s);
					function k(e, t, n, r, o) {
						this.static_tree = e, this.extra_bits = t, this.extra_base = n, this.elems = r, this.max_length = o, this.has_stree = e && e.length;
					}
					function S(e, t) {
						this.dyn_tree = e, this.max_code = 0, this.stat_desc = t;
					}
					function N(e) {
						return e < 256 ? m[e] : m[256 + (e >>> 7)];
					}
					function E(e, t) {
						e.pending_buf[e.pending++] = 255 & t, e.pending_buf[e.pending++] = t >>> 8 & 255;
					}
					function I(e, t, n) {
						e.bi_valid > 16 - n ? (e.bi_buf |= t << e.bi_valid & 65535, E(e, e.bi_buf), e.bi_buf = t >> 16 - e.bi_valid, e.bi_valid += n - 16) : (e.bi_buf |= t << e.bi_valid & 65535, e.bi_valid += n);
					}
					function T(e, t, n) {
						I(e, n[2 * t], n[2 * t + 1]);
					}
					function C(e, t) {
						for (var n = 0; n |= 1 & e, e >>>= 1, n <<= 1, 0 < --t;);
						return n >>> 1;
					}
					function $(e, t, n) {
						var r, o, i = new Array(16), a = 0;
						for (r = 1; r <= l; r++) i[r] = a = a + n[r - 1] << 1;
						for (o = 0; o <= t; o++) {
							var s = e[2 * o + 1];
							0 !== s && (e[2 * o] = C(i[s]++, s));
						}
					}
					function A(e) {
						for (var t = 0; t < a; t++) e.dyn_ltree[2 * t] = 0;
						for (t = 0; t < s; t++) e.dyn_dtree[2 * t] = 0;
						for (t = 0; t < 19; t++) e.bl_tree[2 * t] = 0;
						e.dyn_ltree[512] = 1, e.opt_len = e.static_len = 0, e.last_lit = e.matches = 0;
					}
					function _(e) {
						8 < e.bi_valid ? E(e, e.bi_buf) : 0 < e.bi_valid && (e.pending_buf[e.pending++] = e.bi_buf), e.bi_buf = 0, e.bi_valid = 0;
					}
					function P(e, t, n, r) {
						var o = 2 * t, i = 2 * n;
						return e[o] < e[i] || e[o] === e[i] && r[t] <= r[n];
					}
					function R(e, t, n) {
						for (var r = e.heap[n], o = n << 1; o <= e.heap_len && (o < e.heap_len && P(t, e.heap[o + 1], e.heap[o], e.depth) && o++, !P(t, r, e.heap[o], e.depth));) e.heap[n] = e.heap[o], n = o, o <<= 1;
						e.heap[n] = r;
					}
					function M(e, t, n) {
						var r, o, a, s, l = 0;
						if (0 !== e.last_lit) for (; r = e.pending_buf[e.d_buf + 2 * l] << 8 | e.pending_buf[e.d_buf + 2 * l + 1], o = e.pending_buf[e.l_buf + l], l++, 0 === r ? T(e, o, t) : (T(e, (a = g[o]) + i + 1, t), 0 !== (s = c[a]) && I(e, o -= w[a], s), T(e, a = N(--r), n), 0 !== (s = u[a]) && I(e, r -= x[a], s)), l < e.last_lit;);
						T(e, 256, t);
					}
					function D(e, t) {
						var n, r, o, i = t.dyn_tree, a = t.stat_desc.static_tree, s = t.stat_desc.has_stree, c = t.stat_desc.elems, u = -1;
						for (e.heap_len = 0, e.heap_max = 573, n = 0; n < c; n++) 0 !== i[2 * n] ? (e.heap[++e.heap_len] = u = n, e.depth[n] = 0) : i[2 * n + 1] = 0;
						for (; e.heap_len < 2;) i[2 * (o = e.heap[++e.heap_len] = u < 2 ? ++u : 0)] = 1, e.depth[o] = 0, e.opt_len--, s && (e.static_len -= a[2 * o + 1]);
						for (t.max_code = u, n = e.heap_len >> 1; 1 <= n; n--) R(e, i, n);
						for (o = c; n = e.heap[1], e.heap[1] = e.heap[e.heap_len--], R(e, i, 1), r = e.heap[1], e.heap[--e.heap_max] = n, e.heap[--e.heap_max] = r, i[2 * o] = i[2 * n] + i[2 * r], e.depth[o] = (e.depth[n] >= e.depth[r] ? e.depth[n] : e.depth[r]) + 1, i[2 * n + 1] = i[2 * r + 1] = o, e.heap[1] = o++, R(e, i, 1), 2 <= e.heap_len;);
						e.heap[--e.heap_max] = e.heap[1], function(e, t) {
							var n, r, o, i, a, s, c = t.dyn_tree, u = t.max_code, d = t.stat_desc.static_tree, p = t.stat_desc.has_stree, f = t.stat_desc.extra_bits, h = t.stat_desc.extra_base, m = t.stat_desc.max_length, g = 0;
							for (i = 0; i <= l; i++) e.bl_count[i] = 0;
							for (c[2 * e.heap[e.heap_max] + 1] = 0, n = e.heap_max + 1; n < 573; n++) m < (i = c[2 * c[2 * (r = e.heap[n]) + 1] + 1] + 1) && (i = m, g++), c[2 * r + 1] = i, u < r || (e.bl_count[i]++, a = 0, h <= r && (a = f[r - h]), s = c[2 * r], e.opt_len += s * (i + a), p && (e.static_len += s * (d[2 * r + 1] + a)));
							if (0 !== g) {
								do {
									for (i = m - 1; 0 === e.bl_count[i];) i--;
									e.bl_count[i]--, e.bl_count[i + 1] += 2, e.bl_count[m]--, g -= 2;
								} while (0 < g);
								for (i = m; 0 !== i; i--) for (r = e.bl_count[i]; 0 !== r;) u < (o = e.heap[--n]) || (c[2 * o + 1] !== i && (e.opt_len += (i - c[2 * o + 1]) * c[2 * o], c[2 * o + 1] = i), r--);
							}
						}(e, t), $(i, u, e.bl_count);
					}
					function L(e, t, n) {
						var r, o, i = -1, a = t[1], s = 0, l = 7, c = 4;
						for (0 === a && (l = 138, c = 3), t[2 * (n + 1) + 1] = 65535, r = 0; r <= n; r++) o = a, a = t[2 * (r + 1) + 1], ++s < l && o === a || (s < c ? e.bl_tree[2 * o] += s : 0 !== o ? (o !== i && e.bl_tree[2 * o]++, e.bl_tree[32]++) : s <= 10 ? e.bl_tree[34]++ : e.bl_tree[36]++, i = o, c = (s = 0) === a ? (l = 138, 3) : o === a ? (l = 6, 3) : (l = 7, 4));
					}
					function O(e, t, n) {
						var r, o, i = -1, a = t[1], s = 0, l = 7, c = 4;
						for (0 === a && (l = 138, c = 3), r = 0; r <= n; r++) if (o = a, a = t[2 * (r + 1) + 1], !(++s < l && o === a)) {
							if (s < c) for (; T(e, o, e.bl_tree), 0 != --s;);
							else 0 !== o ? (o !== i && (T(e, o, e.bl_tree), s--), T(e, 16, e.bl_tree), I(e, s - 3, 2)) : s <= 10 ? (T(e, 17, e.bl_tree), I(e, s - 3, 3)) : (T(e, 18, e.bl_tree), I(e, s - 11, 7));
							i = o, c = (s = 0) === a ? (l = 138, 3) : o === a ? (l = 6, 3) : (l = 7, 4);
						}
					}
					o(x);
					var F = !1;
					function B(e, t, n, o) {
						I(e, 0 + (o ? 1 : 0), 3), function(e, t, n) {
							_(e), E(e, n), E(e, ~n), r.arraySet(e.pending_buf, e.window, t, n, e.pending), e.pending += n;
						}(e, t, n);
					}
					n._tr_init = function(e) {
						F || (function() {
							var e, t, n, r, o, i = new Array(16);
							for (r = n = 0; r < 28; r++) for (w[r] = n, e = 0; e < 1 << c[r]; e++) g[n++] = r;
							for (g[n - 1] = r, r = o = 0; r < 16; r++) for (x[r] = o, e = 0; e < 1 << u[r]; e++) m[o++] = r;
							for (o >>= 7; r < s; r++) for (x[r] = o << 7, e = 0; e < 1 << u[r] - 7; e++) m[256 + o++] = r;
							for (t = 0; t <= l; t++) i[t] = 0;
							for (e = 0; e <= 143;) f[2 * e + 1] = 8, e++, i[8]++;
							for (; e <= 255;) f[2 * e + 1] = 9, e++, i[9]++;
							for (; e <= 279;) f[2 * e + 1] = 7, e++, i[7]++;
							for (; e <= 287;) f[2 * e + 1] = 8, e++, i[8]++;
							for ($(f, 287, i), e = 0; e < s; e++) h[2 * e + 1] = 5, h[2 * e] = C(e, 5);
							b = new k(f, c, 257, a, l), v = new k(h, u, 0, s, l), y = new k(new Array(0), d, 0, 19, 7);
						}(), F = !0), e.l_desc = new S(e.dyn_ltree, b), e.d_desc = new S(e.dyn_dtree, v), e.bl_desc = new S(e.bl_tree, y), e.bi_buf = 0, e.bi_valid = 0, A(e);
					}, n._tr_stored_block = B, n._tr_flush_block = function(e, t, n, r) {
						var o, a, s = 0;
						0 < e.level ? (2 === e.strm.data_type && (e.strm.data_type = function(e) {
							var t, n = 4093624447;
							for (t = 0; t <= 31; t++, n >>>= 1) if (1 & n && 0 !== e.dyn_ltree[2 * t]) return 0;
							if (0 !== e.dyn_ltree[18] || 0 !== e.dyn_ltree[20] || 0 !== e.dyn_ltree[26]) return 1;
							for (t = 32; t < i; t++) if (0 !== e.dyn_ltree[2 * t]) return 1;
							return 0;
						}(e)), D(e, e.l_desc), D(e, e.d_desc), s = function(e) {
							var t;
							for (L(e, e.dyn_ltree, e.l_desc.max_code), L(e, e.dyn_dtree, e.d_desc.max_code), D(e, e.bl_desc), t = 18; 3 <= t && 0 === e.bl_tree[2 * p[t] + 1]; t--);
							return e.opt_len += 3 * (t + 1) + 5 + 5 + 4, t;
						}(e), o = e.opt_len + 3 + 7 >>> 3, (a = e.static_len + 3 + 7 >>> 3) <= o && (o = a)) : o = a = n + 5, n + 4 <= o && -1 !== t ? B(e, t, n, r) : 4 === e.strategy || a === o ? (I(e, 2 + (r ? 1 : 0), 3), M(e, f, h)) : (I(e, 4 + (r ? 1 : 0), 3), function(e, t, n, r) {
							var o;
							for (I(e, t - 257, 5), I(e, n - 1, 5), I(e, r - 4, 4), o = 0; o < r; o++) I(e, e.bl_tree[2 * p[o] + 1], 3);
							O(e, e.dyn_ltree, t - 1), O(e, e.dyn_dtree, n - 1);
						}(e, e.l_desc.max_code + 1, e.d_desc.max_code + 1, s + 1), M(e, e.dyn_ltree, e.dyn_dtree)), A(e), r && _(e);
					}, n._tr_tally = function(e, t, n) {
						return e.pending_buf[e.d_buf + 2 * e.last_lit] = t >>> 8 & 255, e.pending_buf[e.d_buf + 2 * e.last_lit + 1] = 255 & t, e.pending_buf[e.l_buf + e.last_lit] = 255 & n, e.last_lit++, 0 === t ? e.dyn_ltree[2 * n]++ : (e.matches++, t--, e.dyn_ltree[2 * (g[n] + i + 1)]++, e.dyn_dtree[2 * N(t)]++), e.last_lit === e.lit_bufsize - 1;
					}, n._tr_align = function(e) {
						I(e, 2, 3), T(e, 256, f), function(e) {
							16 === e.bi_valid ? (E(e, e.bi_buf), e.bi_buf = 0, e.bi_valid = 0) : 8 <= e.bi_valid && (e.pending_buf[e.pending++] = 255 & e.bi_buf, e.bi_buf >>= 8, e.bi_valid -= 8);
						}(e);
					};
				}, { "../utils/common": 41 }],
				53: [function(e, t, n) {
					"use strict";
					t.exports = function() {
						this.input = null, this.next_in = 0, this.avail_in = 0, this.total_in = 0, this.output = null, this.next_out = 0, this.avail_out = 0, this.total_out = 0, this.msg = "", this.state = null, this.data_type = 2, this.adler = 0;
					};
				}, {}],
				54: [function(e, t, n) {
					(function(e) {
						(function(e) {
							"use strict";
							if (!e.setImmediate) {
								var t, n, r, o, i = 1, a = {}, s = !1, l = e.document, c = Object.getPrototypeOf && Object.getPrototypeOf(e);
								c = c && c.setTimeout ? c : e, t = "[object process]" === {}.toString.call(e.process) ? function(e) {
									process.nextTick(function() {
										d(e);
									});
								} : function() {
									if (e.postMessage && !e.importScripts) {
										var t = !0, n = e.onmessage;
										return e.onmessage = function() {
											t = !1;
										}, e.postMessage("", "*"), e.onmessage = n, t;
									}
								}() ? (o = "setImmediate$" + Math.random() + "$", e.addEventListener ? e.addEventListener("message", p, !1) : e.attachEvent("onmessage", p), function(t) {
									e.postMessage(o + t, "*");
								}) : e.MessageChannel ? ((r = new MessageChannel()).port1.onmessage = function(e) {
									d(e.data);
								}, function(e) {
									r.port2.postMessage(e);
								}) : l && "onreadystatechange" in l.createElement("script") ? (n = l.documentElement, function(e) {
									var t = l.createElement("script");
									t.onreadystatechange = function() {
										d(e), t.onreadystatechange = null, n.removeChild(t), t = null;
									}, n.appendChild(t);
								}) : function(e) {
									setTimeout(d, 0, e);
								}, c.setImmediate = function(e) {
									"function" != typeof e && (e = new Function("" + e));
									for (var n = new Array(arguments.length - 1), r = 0; r < n.length; r++) n[r] = arguments[r + 1];
									return a[i] = {
										callback: e,
										args: n
									}, t(i), i++;
								}, c.clearImmediate = u;
							}
							function u(e) {
								delete a[e];
							}
							function d(e) {
								if (s) setTimeout(d, 0, e);
								else {
									var t = a[e];
									if (t) {
										s = !0;
										try {
											(function(e) {
												var t = e.callback, n = e.args;
												switch (n.length) {
													case 0:
														t();
														break;
													case 1:
														t(n[0]);
														break;
													case 2:
														t(n[0], n[1]);
														break;
													case 3:
														t(n[0], n[1], n[2]);
														break;
													default: t.apply(void 0, n);
												}
											})(t);
										} finally {
											u(e), s = !1;
										}
									}
								}
							}
							function p(t) {
								t.source === e && "string" == typeof t.data && 0 === t.data.indexOf(o) && d(+t.data.slice(o.length));
							}
						})("undefined" == typeof self ? void 0 === e ? this : e : self);
					}).call(this, "undefined" != typeof global ? global : "undefined" != typeof self ? self : "undefined" != typeof window ? window : {});
				}, {}]
			}, {}, [10])(10);
		});
	}), c = a((e) => {
		function t(e, t) {
			return void 0 === t && (t = Object), t && "function" == typeof t.getOwnPropertyDescriptors && (e = t.create(null, t.getOwnPropertyDescriptors(e))), t && "function" == typeof t.freeze ? t.freeze(e) : e;
		}
		function n(e, t) {
			return Object.prototype.hasOwnProperty.call(e, t);
		}
		var r = t({
			allowfullscreen: !0,
			async: !0,
			autofocus: !0,
			autoplay: !0,
			checked: !0,
			controls: !0,
			default: !0,
			defer: !0,
			disabled: !0,
			formnovalidate: !0,
			hidden: !0,
			ismap: !0,
			itemscope: !0,
			loop: !0,
			multiple: !0,
			muted: !0,
			nomodule: !0,
			novalidate: !0,
			open: !0,
			playsinline: !0,
			readonly: !0,
			required: !0,
			reversed: !0,
			selected: !0
		});
		var o = t({
			area: !0,
			base: !0,
			br: !0,
			col: !0,
			embed: !0,
			hr: !0,
			img: !0,
			input: !0,
			link: !0,
			meta: !0,
			param: !0,
			source: !0,
			track: !0,
			wbr: !0
		});
		var i = t({
			script: !1,
			style: !1,
			textarea: !0,
			title: !0
		});
		function a(e) {
			return e === s.HTML;
		}
		var s = t({
			HTML: "text/html",
			XML_APPLICATION: "application/xml",
			XML_TEXT: "text/xml",
			XML_XHTML_APPLICATION: "application/xhtml+xml",
			XML_SVG_IMAGE: "image/svg+xml"
		}), l = Object.keys(s).map(function(e) {
			return s[e];
		});
		var c = t({
			HTML: "http://www.w3.org/1999/xhtml",
			SVG: "http://www.w3.org/2000/svg",
			XML: "http://www.w3.org/XML/1998/namespace",
			XMLNS: "http://www.w3.org/2000/xmlns/"
		});
		e.assign = function(e, t) {
			if (null === e || "object" != typeof e) throw new TypeError("target is not an object");
			for (var r in t) n(t, r) && (e[r] = t[r]);
			return e;
		}, e.find = function(e, t, r) {
			if (void 0 === r && (r = Array.prototype), e && "function" == typeof r.find) return r.find.call(e, t);
			for (var o = 0; o < e.length; o++) if (n(e, o)) {
				var i = e[o];
				if (t.call(void 0, i, o, e)) return i;
			}
		}, e.freeze = t, e.HTML_BOOLEAN_ATTRIBUTES = r, e.HTML_RAW_TEXT_ELEMENTS = i, e.HTML_VOID_ELEMENTS = o, e.hasDefaultHTMLNamespace = function(e) {
			return a(e) || e === s.XML_XHTML_APPLICATION;
		}, e.hasOwn = n, e.isHTMLBooleanAttribute = function(e) {
			return n(r, e.toLowerCase());
		}, e.isHTMLRawTextElement = function(e) {
			var t = e.toLowerCase();
			return n(i, t) && !i[t];
		}, e.isHTMLEscapableRawTextElement = function(e) {
			var t = e.toLowerCase();
			return n(i, t) && i[t];
		}, e.isHTMLMimeType = a, e.isHTMLVoidElement = function(e) {
			return n(o, e.toLowerCase());
		}, e.isValidMimeType = function(e) {
			return l.indexOf(e) > -1;
		}, e.MIME_TYPE = s, e.NAMESPACE = c;
	}), u = a((e) => {
		function t(e, t) {
			e.prototype = Object.create(Error.prototype, {
				constructor: { value: e },
				name: {
					value: e.name,
					enumerable: !0,
					writable: t
				}
			});
		}
		var n = c().freeze({
			Error: "Error",
			IndexSizeError: "IndexSizeError",
			DomstringSizeError: "DomstringSizeError",
			HierarchyRequestError: "HierarchyRequestError",
			WrongDocumentError: "WrongDocumentError",
			InvalidCharacterError: "InvalidCharacterError",
			NoDataAllowedError: "NoDataAllowedError",
			NoModificationAllowedError: "NoModificationAllowedError",
			NotFoundError: "NotFoundError",
			NotSupportedError: "NotSupportedError",
			InUseAttributeError: "InUseAttributeError",
			InvalidStateError: "InvalidStateError",
			SyntaxError: "SyntaxError",
			InvalidModificationError: "InvalidModificationError",
			NamespaceError: "NamespaceError",
			InvalidAccessError: "InvalidAccessError",
			ValidationError: "ValidationError",
			TypeMismatchError: "TypeMismatchError",
			SecurityError: "SecurityError",
			NetworkError: "NetworkError",
			AbortError: "AbortError",
			URLMismatchError: "URLMismatchError",
			QuotaExceededError: "QuotaExceededError",
			TimeoutError: "TimeoutError",
			InvalidNodeTypeError: "InvalidNodeTypeError",
			DataCloneError: "DataCloneError",
			EncodingError: "EncodingError",
			NotReadableError: "NotReadableError",
			UnknownError: "UnknownError",
			ConstraintError: "ConstraintError",
			DataError: "DataError",
			TransactionInactiveError: "TransactionInactiveError",
			ReadOnlyError: "ReadOnlyError",
			VersionError: "VersionError",
			OperationError: "OperationError",
			NotAllowedError: "NotAllowedError",
			OptOutError: "OptOutError"
		}), r = Object.keys(n);
		function o(e) {
			return "number" == typeof e && e >= 1 && e <= 25;
		}
		function i(e, t) {
			o(e) ? (this.name = r[e], this.message = t || "") : (this.message = e, this.name = function(e) {
				return "string" == typeof e && e.substring(e.length - n.Error.length) === n.Error;
			}(t) ? t : n.Error), Error.captureStackTrace && Error.captureStackTrace(this, i);
		}
		t(i, !0), Object.defineProperties(i.prototype, { code: {
			enumerable: !0,
			get: function() {
				var e = r.indexOf(this.name);
				return o(e) ? e : 0;
			}
		} });
		for (var a = {
			INDEX_SIZE_ERR: 1,
			DOMSTRING_SIZE_ERR: 2,
			HIERARCHY_REQUEST_ERR: 3,
			WRONG_DOCUMENT_ERR: 4,
			INVALID_CHARACTER_ERR: 5,
			NO_DATA_ALLOWED_ERR: 6,
			NO_MODIFICATION_ALLOWED_ERR: 7,
			NOT_FOUND_ERR: 8,
			NOT_SUPPORTED_ERR: 9,
			INUSE_ATTRIBUTE_ERR: 10,
			INVALID_STATE_ERR: 11,
			SYNTAX_ERR: 12,
			INVALID_MODIFICATION_ERR: 13,
			NAMESPACE_ERR: 14,
			INVALID_ACCESS_ERR: 15,
			VALIDATION_ERR: 16,
			TYPE_MISMATCH_ERR: 17,
			SECURITY_ERR: 18,
			NETWORK_ERR: 19,
			ABORT_ERR: 20,
			URL_MISMATCH_ERR: 21,
			QUOTA_EXCEEDED_ERR: 22,
			TIMEOUT_ERR: 23,
			INVALID_NODE_TYPE_ERR: 24,
			DATA_CLONE_ERR: 25
		}, s = Object.entries(a), l = 0; l < s.length; l++) i[s[l][0]] = s[l][1];
		function u(e, t, n) {
			this.message = e, this.locator = t, this.cause = n, Error.captureStackTrace && Error.captureStackTrace(this, u);
		}
		t(u), e.DOMException = i, e.DOMExceptionName = n, e.ExceptionCode = a, e.ParseError = u;
	}), d = a((e) => {
		function t(e) {
			try {
				"function" != typeof e && (e = RegExp);
				var t = new e("𝌆", "u").exec("𝌆");
				return !!t && 2 === t[0].length;
			} catch (n) {}
			return !1;
		}
		var n = t();
		function r(e) {
			if ("[" !== e.source[0]) throw new Error(e + " can not be used with chars");
			return e.source.slice(1, e.source.lastIndexOf("]"));
		}
		function o(e, t) {
			if ("[" !== e.source[0]) throw new Error("/" + e.source + "/ can not be used with chars_without");
			if (!t || "string" != typeof t) throw new Error(JSON.stringify(t) + " is not a valid search");
			if (-1 === e.source.indexOf(t)) throw new Error("\"" + t + "\" is not is /" + e.source + "/");
			if ("-" === t && 1 !== e.source.indexOf(t)) throw new Error("\"" + t + "\" is not at the first postion of /" + e.source + "/");
			return new RegExp(e.source.replace(t, ""), n ? "u" : "");
		}
		function i(e) {
			var t = this;
			return new RegExp(Array.prototype.slice.call(arguments).map(function(e) {
				var n = "string" == typeof e;
				if (n && void 0 === t && "|" === e) throw new Error("use regg instead of reg to wrap expressions with `|`!");
				return n ? e : e.source;
			}).join(""), n ? "u" : "");
		}
		function a(e) {
			if (0 === arguments.length) throw new Error("no parameters provided");
			return i.apply(a, ["(?:"].concat(Array.prototype.slice.call(arguments), [")"]));
		}
		var s = /[-\x09\x0A\x0D\x20-\x2C\x2E-\uD7FF\uE000-\uFFFD]/;
		n && (s = i("[", r(s), "\\u{10000}-\\u{10FFFF}", "]"));
		var l = new RegExp("[^" + r(s) + "]", n ? "u" : ""), c = /[\x20\x09\x0D\x0A]/, u = r(c), d = i(c, "+"), p = i(c, "*"), f = /[:_a-zA-Z\xC0-\xD6\xD8-\xF6\xF8-\u02FF\u0370-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD]/;
		n && (f = i("[", r(f), "\\u{10000}-\\u{10FFFF}", "]"));
		var h = i("[", r(f), r(/[-.0-9\xB7]/), r(/[\u0300-\u036F\u203F-\u2040]/), "]"), m = i(f, h, "*"), g = i("^", m, "$"), w = i(h, "+"), b = a(i("&", m, ";"), "|", a(/&#[0-9]+;|&#x[0-9a-fA-F]+;/)), v = i("%", m, ";"), y = a(i("\"", a(/[^%&"]/, "|", v, "|", b), "*", "\""), "|", i("'", a(/[^%&']/, "|", v, "|", b), "*", "'")), x = a("\"", a(/[^<&"]/, "|", b), "*", "\"", "|", "'", a(/[^<&']/, "|", b), "*", "'"), k = i(o(f, ":"), o(h, ":"), "*"), S = i("^", k, "$"), N = i(k, a(":", k), "?"), E = i("^", N, "$"), I = i("(", N, ")"), T = a(/"[^"]*"|'[^']*'/), C = i(/^<\?/, "(", m, ")", a(d, "(?!", c, ")(", s, "*?)"), "?", /\?>/), $ = /[\x20\x0D\x0Aa-zA-Z0-9-'()+,./:=?;!*#@$_%]/, A = a("\"", $, "*\"", "|", "'", o($, "'"), "*'"), _ = "<!--", P = i(_, a(o(s, "-"), "|", i("-", o(s, "-"))), "*", "-->"), R = "#PCDATA", M = a("EMPTY", "|", "ANY", "|", a(i(/\(/, p, R, a(p, /\|/, p, N), "*", p, /\)\*/), "|", i(/\(/, p, R, p, /\)/)), "|", i(/\([^>]+\)/, /[?*+]?/)), D = i("<!ELEMENT", d, a(N, "|", v), d, a(M, "|", v), p, ">"), L = i("<!ATTLIST", d, m, a(d, m, d, a(/CDATA|ID|IDREF|IDREFS|ENTITY|ENTITIES|NMTOKEN|NMTOKENS/, "|", a(i("NOTATION", d, /\(/, p, m, a(p, /\|/, p, m), "*", p, /\)/), "|", i(/\(/, p, w, a(p, /\|/, p, w), "*", p, /\)/))), d, a(/#REQUIRED|#IMPLIED/, "|", a(a("#FIXED", d), "?", x))), "*", p, ">"), O = "about:legacy-compat", F = a("\"" + O + "\"", "|", "'" + O + "'"), B = "SYSTEM", U = "PUBLIC", z = a(a(B, d, T), "|", a(U, d, A, d, T)), j = i("^", a(a(B, d, "(?<SystemLiteralOnly>", T, ")"), "|", a(U, d, "(?<PubidLiteral>", A, ")", d, "(?<SystemLiteral>", T, ")"))), H = i("^", A, "$"), q = i("^", T, "$"), W = a(y, "|", a(z, a(d, "NDATA", d, m), "?")), X = "<!ENTITY", V = a(i(X, d, m, d, W, p, ">"), "|", i(X, d, "%", d, m, d, a(y, "|", z), p, ">")), G = i("<!NOTATION", d, m, d, a(z, "|", i(U, d, A)), p, ">"), Z = i(p, "=", p), Y = /1[.]\d+/, J = i(d, "version", Z, a("'", Y, "'", "|", "\"", Y, "\"")), Q = /[A-Za-z][-A-Za-z0-9._]*/, K = i(/^<\?xml/, J, a(d, "encoding", Z, a("\"", Q, "\"", "|", "'", Q, "'")), "?", a(d, "standalone", Z, a("'", a("yes", "|", "no"), "'", "|", "\"", a("yes", "|", "no"), "\"")), "?", p, /\?>/), ee = i(/<!\[CDATA\[/, i(s, "*?", /\]\]>/));
		e.chars = r, e.chars_without = o, e.detectUnicodeSupport = t, e.reg = i, e.regg = a, e.ABOUT_LEGACY_COMPAT = O, e.ABOUT_LEGACY_COMPAT_SystemLiteral = F, e.AttlistDecl = L, e.CDATA_START = "<![CDATA[", e.CDATA_END = "]]>", e.CDSect = ee, e.Char = s, e.Comment = P, e.COMMENT_START = _, e.COMMENT_END = "-->", e.DOCTYPE_DECL_START = "<!DOCTYPE", e.elementdecl = D, e.EntityDecl = V, e.EntityValue = y, e.ExternalID = z, e.ExternalID_match = j, e.Name = m, e.Name_exact = g, e.NCName_exact = S, e.NotationDecl = G, e.Reference = b, e.PEReference = v, e.PI = C, e.PUBLIC = U, e.PubidLiteral = A, e.PubidLiteral_match = H, e.QName = N, e.QName_exact = E, e.QName_group = I, e.S = d, e.SChar_s = u, e.S_OPT = p, e.SYSTEM = B, e.SystemLiteral = T, e.SystemLiteral_match = q, e.InvalidChar = l, e.UNICODE_REPLACEMENT_CHARACTER = "�", e.UNICODE_SUPPORT = n, e.XMLDecl = K;
	}), p = a((e) => {
		var t = c(), n = t.find, r = t.hasDefaultHTMLNamespace, o = t.hasOwn, i = t.isHTMLMimeType, a = t.isHTMLRawTextElement, s = t.isHTMLVoidElement, l = t.MIME_TYPE, p = t.NAMESPACE, f = Symbol(), h = u(), m = h.DOMException, g = h.DOMExceptionName, w = d();
		function b(e) {
			if (e !== f) throw new TypeError("Illegal constructor");
		}
		function v(e) {
			return "" !== e;
		}
		function y(e, t) {
			return o(e, t) || (e[t] = !0), e;
		}
		function x(e) {
			if (!e) return [];
			var t = function(e) {
				return e ? e.split(/[\t\n\f\r ]+/).filter(v) : [];
			}(e);
			return Object.keys(t.reduce(y, {}));
		}
		function k(e) {
			if (!w.QName_exact.test(e)) throw new m(m.INVALID_CHARACTER_ERR, "invalid character in qualified name \"" + e + "\"");
		}
		function S(e, n) {
			k(n), e = e || null;
			var r = null, o = n;
			if (n.indexOf(":") >= 0) {
				var i = n.split(":");
				r = i[0], o = i[1];
			}
			if (null !== r && null === e) throw new m(m.NAMESPACE_ERR, "prefix is non-null and namespace is null");
			if ("xml" === r && e !== t.NAMESPACE.XML) throw new m(m.NAMESPACE_ERR, "prefix is \"xml\" and namespace is not the XML namespace");
			if (("xmlns" === r || "xmlns" === n) && e !== t.NAMESPACE.XMLNS) throw new m(m.NAMESPACE_ERR, "either qualifiedName or prefix is \"xmlns\" and namespace is not the XMLNS namespace");
			if (e === t.NAMESPACE.XMLNS && "xmlns" !== r && "xmlns" !== n) throw new m(m.NAMESPACE_ERR, "namespace is the XMLNS namespace and neither qualifiedName nor prefix is \"xmlns\"");
			return [
				e,
				r,
				o
			];
		}
		function N(e, t) {
			for (var n in e) o(e, n) && (t[n] = e[n]);
		}
		function E(e, t) {
			var n = e.prototype;
			if (!(n instanceof t)) {
				function r() {}
				r.prototype = t.prototype, N(n, r = new r()), e.prototype = n = r;
			}
			n.constructor != e && ("function" != typeof e && console.error("unknown Class:" + e), n.constructor = e);
		}
		var I = {}, T = I.ELEMENT_NODE = 1, C = I.ATTRIBUTE_NODE = 2, $ = I.TEXT_NODE = 3, A = I.CDATA_SECTION_NODE = 4, _ = I.ENTITY_REFERENCE_NODE = 5, P = I.ENTITY_NODE = 6, R = I.PROCESSING_INSTRUCTION_NODE = 7, M = I.COMMENT_NODE = 8, D = I.DOCUMENT_NODE = 9, L = I.DOCUMENT_TYPE_NODE = 10, O = I.DOCUMENT_FRAGMENT_NODE = 11, F = I.NOTATION_NODE = 12, B = t.freeze({
			DOCUMENT_POSITION_DISCONNECTED: 1,
			DOCUMENT_POSITION_PRECEDING: 2,
			DOCUMENT_POSITION_FOLLOWING: 4,
			DOCUMENT_POSITION_CONTAINS: 8,
			DOCUMENT_POSITION_CONTAINED_BY: 16,
			DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC: 32
		});
		function U(e, t) {
			if (t.length < e.length) return U(t, e);
			var n = null;
			for (var r in e) {
				if (e[r] !== t[r]) return n;
				n = e[r];
			}
			return n;
		}
		function z(e) {
			return e.guid || (e.guid = Math.random()), e.guid;
		}
		function j() {}
		function H(e, t) {
			this._node = e, this._refresh = t, q(this);
		}
		function q(e) {
			var t = e._node._inc || e._node.ownerDocument._inc;
			if (e._inc !== t) {
				var n = e._refresh(e._node);
				if (Pe(e, "length", n.length), !e.$$length || n.length < e.$$length) for (var r = n.length; r in e; r++) o(e, r) && delete e[r];
				N(n, e), e._inc = t;
			}
		}
		function W() {
			this._nsIndex = Object.create(null), this._noNsIndex = Object.create(null);
		}
		function X(e, t) {
			for (var n = 0; n < e.length;) {
				if (e[n] === t) return n;
				n++;
			}
		}
		function V(e, t, n) {
			if (!t) return e._noNsIndex;
			var r = e._nsIndex[t];
			return !r && n && (r = e._nsIndex[t] = Object.create(null)), r;
		}
		function G(e, t, n, r) {
			if (r ? t[X(t, r)] = n : (t[t.length] = n, t.length++), function(e, t) {
				V(e, t.namespaceURI, !0)[t.localName] = t;
			}(t, n), e) {
				n.ownerElement = e;
				var o = e.ownerDocument;
				o && (r && ne(o, e, r), function(e, t, n) {
					e && e._inc++, n.namespaceURI === p.XMLNS && (t._nsMap[n.prefix ? n.localName : ""] = n.value);
				}(o, e, n));
			}
		}
		function Z(e, t, n) {
			var r = X(t, n);
			if (r >= 0) {
				for (var o = t.length - 1; r <= o;) t[r] = t[++r];
				if (t.length = o, function(e, t) {
					var n = V(e, t.namespaceURI, !1);
					n && delete n[t.localName];
				}(t, n), e) {
					var i = e.ownerDocument;
					i && ne(i, e, n), n.ownerElement = null;
				}
			}
		}
		function Y() {}
		function J(e) {
			b(e);
		}
		function Q(e) {
			return ("<" == e ? "&lt;" : ">" == e && "&gt;") || "&" == e && "&amp;" || "\"" == e && "&quot;" || "&#" + e.charCodeAt() + ";";
		}
		function K(e, t) {
			ee(e, null, { enter: function(e) {
				return !t(e) || ee.STOP;
			} });
		}
		function ee(e, t, n) {
			for (var r = [{
				node: e,
				context: t,
				phase: ee.ENTER
			}]; r.length > 0;) {
				var o = r.pop();
				if (o.phase === ee.ENTER) {
					var i = n.enter(o.node, o.context);
					if (i === ee.STOP) return ee.STOP;
					if (r.push({
						node: o.node,
						context: i,
						phase: ee.EXIT
					}), null == i) continue;
					for (var a = o.node.lastChild; a;) r.push({
						node: a,
						context: i,
						phase: ee.ENTER
					}), a = a.previousSibling;
				} else n.exit && n.exit(o.node, o.context);
			}
		}
		function te(e, t) {
			b(e);
			var n = t || {};
			this.ownerDocument = this, this.contentType = n.contentType || l.XML_APPLICATION, this.type = i(this.contentType) ? "html" : "xml";
		}
		function ne(e, t, n, r) {
			e && e._inc++, n.namespaceURI === p.XMLNS && delete t._nsMap[n.prefix ? n.localName : ""];
		}
		function re(e, t, n) {
			if (e && e._inc) {
				e._inc++;
				var r = t.childNodes;
				if (n && !n.nextSibling) r[r.length++] = n;
				else {
					for (var o = t.firstChild, i = 0; o;) r[i++] = o, o = o.nextSibling;
					r.length = i, delete r[r.length];
				}
			}
		}
		function oe(e, t) {
			if (e !== t.parentNode) throw new m(m.NOT_FOUND_ERR, "child's parent is not parent");
			var n = t.previousSibling, r = t.nextSibling;
			return n ? n.nextSibling = r : e.firstChild = r, r ? r.previousSibling = n : e.lastChild = n, re(e.ownerDocument, e), t.parentNode = null, t.previousSibling = null, t.nextSibling = null, t;
		}
		function ie(e) {
			return e && e.nodeType === J.DOCUMENT_TYPE_NODE;
		}
		function ae(e) {
			return e && e.nodeType === J.ELEMENT_NODE;
		}
		function se(e) {
			return e && e.nodeType === J.TEXT_NODE;
		}
		function le(e, t) {
			var r = e.childNodes || [];
			if (n(r, ae) || ie(t)) return !1;
			var o = n(r, ie);
			return !(t && o && r.indexOf(o) > r.indexOf(t));
		}
		function ce(e, t) {
			var r = e.childNodes || [];
			if (n(r, function(e) {
				return ae(e) && e !== t;
			})) return !1;
			var o = n(r, ie);
			return !(t && o && r.indexOf(o) > r.indexOf(t));
		}
		function ue(e, t, n) {
			if (!function(e) {
				return e && (e.nodeType === J.DOCUMENT_NODE || e.nodeType === J.DOCUMENT_FRAGMENT_NODE || e.nodeType === J.ELEMENT_NODE);
			}(e)) throw new m(m.HIERARCHY_REQUEST_ERR, "Unexpected parent node type " + e.nodeType);
			if (n && n.parentNode !== e) throw new m(m.NOT_FOUND_ERR, "child not in parent");
			if (!function(e) {
				return e && (e.nodeType === J.CDATA_SECTION_NODE || e.nodeType === J.COMMENT_NODE || e.nodeType === J.DOCUMENT_FRAGMENT_NODE || e.nodeType === J.DOCUMENT_TYPE_NODE || e.nodeType === J.ELEMENT_NODE || e.nodeType === J.PROCESSING_INSTRUCTION_NODE || e.nodeType === J.TEXT_NODE);
			}(t) || ie(t) && e.nodeType !== J.DOCUMENT_NODE) throw new m(m.HIERARCHY_REQUEST_ERR, "Unexpected node type " + t.nodeType + " for parent node type " + e.nodeType);
		}
		function de(e, t, r) {
			var o = e.childNodes || [], i = t.childNodes || [];
			if (t.nodeType === J.DOCUMENT_FRAGMENT_NODE) {
				var a = i.filter(ae);
				if (a.length > 1 || n(i, se)) throw new m(m.HIERARCHY_REQUEST_ERR, "More than one element or text in fragment");
				if (1 === a.length && !le(e, r)) throw new m(m.HIERARCHY_REQUEST_ERR, "Element in fragment can not be inserted before doctype");
			}
			if (ae(t) && !le(e, r)) throw new m(m.HIERARCHY_REQUEST_ERR, "Only one element can be added and only after doctype");
			if (ie(t)) {
				if (n(o, ie)) throw new m(m.HIERARCHY_REQUEST_ERR, "Only one doctype is allowed");
				var s = n(o, ae);
				if (r && o.indexOf(s) < o.indexOf(r)) throw new m(m.HIERARCHY_REQUEST_ERR, "Doctype can only be inserted before an element");
				if (!r && s) throw new m(m.HIERARCHY_REQUEST_ERR, "Doctype can not be appended since element is present");
			}
		}
		function pe(e, t, r) {
			var o = e.childNodes || [], i = t.childNodes || [];
			if (t.nodeType === J.DOCUMENT_FRAGMENT_NODE) {
				var a = i.filter(ae);
				if (a.length > 1 || n(i, se)) throw new m(m.HIERARCHY_REQUEST_ERR, "More than one element or text in fragment");
				if (1 === a.length && !ce(e, r)) throw new m(m.HIERARCHY_REQUEST_ERR, "Element in fragment can not be inserted before doctype");
			}
			if (ae(t) && !ce(e, r)) throw new m(m.HIERARCHY_REQUEST_ERR, "Only one element can be added and only after doctype");
			if (ie(t)) {
				if (n(o, function(e) {
					return ie(e) && e !== r;
				})) throw new m(m.HIERARCHY_REQUEST_ERR, "Only one doctype is allowed");
				var s = n(o, ae);
				if (r && o.indexOf(s) < o.indexOf(r)) throw new m(m.HIERARCHY_REQUEST_ERR, "Doctype can only be inserted before an element");
			}
		}
		function fe(e, t, n, r) {
			ue(e, t, n), e.nodeType === J.DOCUMENT_NODE && (r || de)(e, t, n);
			var o = t.parentNode;
			if (o && o.removeChild(t), t.nodeType === O) {
				var i = t.firstChild;
				if (null == i) return t;
				var a = t.lastChild;
			} else i = a = t;
			var s = n ? n.previousSibling : e.lastChild;
			i.previousSibling = s, a.nextSibling = n, s ? s.nextSibling = i : e.firstChild = i, null == n ? e.lastChild = a : n.previousSibling = a;
			do
				i.parentNode = e;
			while (i !== a && (i = i.nextSibling));
			return re(e.ownerDocument || e, e, t), t.nodeType == O && (t.firstChild = t.lastChild = null), t;
		}
		function he(e) {
			b(e), this._nsMap = Object.create(null);
		}
		function me(e) {
			b(e), this.namespaceURI = null, this.prefix = null, this.ownerElement = null;
		}
		function ge(e) {
			b(e);
		}
		function we(e) {
			b(e);
		}
		function be(e) {
			b(e);
		}
		function ve(e) {
			b(e);
		}
		function ye(e) {
			b(e);
		}
		function xe(e) {
			b(e);
		}
		function ke(e) {
			b(e);
		}
		function Se(e) {
			b(e);
		}
		function Ne(e) {
			b(e);
		}
		function Ee(e) {
			b(e);
		}
		function Ie() {}
		function Te(e) {
			var t = "function" == typeof e ? {
				requireWellFormed: !1,
				splitCDATASections: !0,
				nodeFilter: e
			} : null != e ? {
				requireWellFormed: !!e.requireWellFormed,
				splitCDATASections: !1 !== e.splitCDATASections,
				nodeFilter: e.nodeFilter || null
			} : {
				requireWellFormed: !1,
				splitCDATASections: !0,
				nodeFilter: null
			};
			var n = [], r = this.nodeType === D && this.documentElement || this, o = r.prefix, i = r.namespaceURI;
			if (i && null == o && null == (o = r.lookupPrefix(i))) var a = [{
				namespace: i,
				prefix: null
			}];
			return Ae(this, n, a, t), n.join("");
		}
		function Ce(e, t, n) {
			var r = e.prefix || "", o = e.namespaceURI;
			if (!o) return !1;
			if ("xml" === r && o === p.XML || o === p.XMLNS) return !1;
			for (var i = n.length; i--;) {
				var a = n[i];
				if (a.prefix === r) return a.namespace !== o;
			}
			return !0;
		}
		function $e(e, t, n, r) {
			if (r && !w.QName_exact.test(t)) throw new m("The attribute name \"" + t + "\" is not a valid XML QName", g.InvalidStateError);
			e.push(" ", t, "=\"", n.replace(/[<>&"\t\n\r]/g, Q), "\"");
		}
		function Ae(e, t, n, r) {
			n || (n = []);
			var o = r.nodeFilter, i = r.requireWellFormed, l = r.splitCDATASections, c = "html" === (e.nodeType === D ? e : e.ownerDocument).type;
			ee(e, { ns: n }, {
				enter: function(e, n) {
					var u = n.ns;
					if (o) {
						if (!(e = o(e))) return null;
						if ("string" == typeof e) return t.push(e), null;
					}
					switch (e.nodeType) {
						case T:
							var d = e.attributes, f = d.length, h = e.tagName, b = h;
							if (!c && !e.prefix && e.namespaceURI) {
								for (var v, y = 0; y < d.length; y++) if ("xmlns" === d.item(y).name) {
									v = d.item(y).value;
									break;
								}
								if (!v) {
									for (var x = u.length - 1; x >= 0; x--) if ("" === (k = u[x]).prefix && k.namespace === e.namespaceURI) {
										v = k.namespace;
										break;
									}
								}
								if (v !== e.namespaceURI) for (x = u.length - 1; x >= 0; x--) {
									var k;
									if ((k = u[x]).namespace === e.namespaceURI) {
										k.prefix && (b = k.prefix + ":" + h);
										break;
									}
								}
							}
							if (i && !w.QName_exact.test(b)) throw new m("The element name \"" + b + "\" is not a valid XML QName", g.InvalidStateError);
							t.push("<", b);
							for (var S = u.slice(), N = 0; N < f; N++) "xmlns" == (E = d.item(N)).prefix ? S.push({
								prefix: E.localName,
								namespace: E.value
							}) : "xmlns" == E.nodeName && S.push({
								prefix: "",
								namespace: E.value
							});
							for (N = 0; N < f; N++) {
								var E;
								if (Ce(E = d.item(N), 0, S)) {
									var I = E.prefix || "", P = E.namespaceURI;
									$e(t, I ? "xmlns:" + I : "xmlns", P, i), S.push({
										prefix: I,
										namespace: P
									});
								}
								var F = o ? o(E) : E;
								F && ("string" == typeof F ? t.push(F) : $e(t, F.name, F.value, i));
							}
							if (h === b && Ce(e, 0, S)) {
								var B = e.prefix || "";
								P = e.namespaceURI;
								$e(t, B ? "xmlns:" + B : "xmlns", P, i), S.push({
									prefix: B,
									namespace: P
								});
							}
							var U = !e.firstChild;
							if (U && (c || e.namespaceURI === p.HTML) && (U = s(h)), U) return t.push("/>"), null;
							if (t.push(">"), c && a(h)) {
								for (var z = e.firstChild; z;) z.data ? t.push(z.data) : Ae(z, t, S.slice(), r), z = z.nextSibling;
								return t.push("</", b, ">"), null;
							}
							return {
								ns: S,
								tag: b
							};
						case D:
						case O:
							if (i && e.nodeType === D && null == e.documentElement) throw new m("The Document has no documentElement", g.InvalidStateError);
							return { ns: u };
						case C: return $e(t, e.name, e.value, i), null;
						case $:
							if (i && w.InvalidChar.test(e.data)) throw new m("The Text node data contains characters outside the XML Char production", g.InvalidStateError);
							return t.push(e.data.replace(/[<&>]/g, Q)), null;
						case A:
							if (i && -1 !== e.data.indexOf("]]>")) throw new m("The CDATASection data contains \"]]>\"", g.InvalidStateError);
							return l ? t.push(w.CDATA_START, e.data.replace(/]]>/g, "]]]]><![CDATA[>"), w.CDATA_END) : t.push(w.CDATA_START, e.data, w.CDATA_END), null;
						case M:
							if (i) {
								if (w.InvalidChar.test(e.data)) throw new m("The comment node data contains characters outside the XML Char production", g.InvalidStateError);
								if (-1 !== e.data.indexOf("--") || "-" === e.data[e.data.length - 1]) throw new m("The comment node data contains \"--\" or ends with \"-\"", g.InvalidStateError);
							}
							return t.push(w.COMMENT_START, e.data, w.COMMENT_END), null;
						case L:
							var j = e.publicId, H = e.systemId;
							if (i) {
								if (!w.Name_exact.test(e.name)) throw new m("The doctype name \"" + e.name + "\" is not a valid XML Name", g.InvalidStateError);
								if (j && !w.PubidLiteral_match.test(j)) throw new m("DocumentType publicId is not a valid PubidLiteral", g.InvalidStateError);
								if (H && "." !== H && !w.SystemLiteral_match.test(H)) throw new m("DocumentType systemId is not a valid SystemLiteral", g.InvalidStateError);
								if (e.internalSubset && -1 !== e.internalSubset.indexOf("]>")) throw new m("DocumentType internalSubset contains \"]>\"", g.InvalidStateError);
							}
							return t.push(w.DOCTYPE_DECL_START, " ", e.name), j ? (t.push(" ", w.PUBLIC, " ", j), H && "." !== H && t.push(" ", H)) : H && "." !== H && t.push(" ", w.SYSTEM, " ", H), e.internalSubset && t.push(" [", e.internalSubset, "]"), t.push(">"), null;
						case R:
							if (i) {
								if (!w.NCName_exact.test(e.target) || "xml" === e.target.toLowerCase()) throw new m("The processing instruction target \"" + e.target + "\" is not a valid XML NCName or is reserved", g.InvalidStateError);
								if (w.InvalidChar.test(e.data)) throw new m("The ProcessingInstruction data contains characters outside the XML Char production", g.InvalidStateError);
								if (-1 !== e.data.indexOf("?>")) throw new m("The ProcessingInstruction data contains \"?>\"", g.InvalidStateError);
							}
							return t.push("<?", e.target, " ", e.data, "?>"), null;
						case _:
							if (i && !w.Name_exact.test(e.nodeName)) throw new m("The entity reference name \"" + e.nodeName + "\" is not a valid XML Name", g.InvalidStateError);
							return t.push("&", e.nodeName, ";"), null;
						default: return t.push("??", e.nodeName), null;
					}
				},
				exit: function(e, n) {
					n && n.tag && t.push("</", n.tag, ">");
				}
			});
		}
		function _e(e, t, n) {
			var r;
			return ee(t, null, { enter: function(t, i) {
				var a = new t.constructor(f);
				for (var s in t) if (o(t, s)) {
					var l = t[s];
					"object" != typeof l && l != a[s] && (a[s] = l);
				}
				t.childNodes && (a.childNodes = new j()), a.ownerDocument = e;
				var c = n;
				switch (a.nodeType) {
					case T:
						var u = t.attributes, d = a.attributes = new W(), p = u.length;
						d._ownerElement = a;
						for (var h = 0; h < p; h++) a.setAttributeNode(_e(e, u.item(h), !0));
						break;
					case C: c = !0;
				}
				return null !== i ? i.appendChild(a) : r = a, c ? a : null;
			} }), r;
		}
		function Pe(e, t, n) {
			e[t] = n;
		}
		function Re(e) {
			for (var t = [], n = e.firstChild; n;) n.nodeType === T && t.push(n), n = n.nextSibling;
			return t;
		}
		j.prototype = {
			length: 0,
			item: function(e) {
				return e >= 0 && e < this.length ? this[e] : null;
			},
			toString: function(e) {
				var t = "function" == typeof e ? {
					requireWellFormed: !1,
					splitCDATASections: !0,
					nodeFilter: e
				} : e ? {
					requireWellFormed: !!e.requireWellFormed,
					splitCDATASections: !1 !== e.splitCDATASections,
					nodeFilter: e.nodeFilter || null
				} : {
					requireWellFormed: !1,
					splitCDATASections: !0,
					nodeFilter: null
				};
				for (var n = [], r = 0; r < this.length; r++) Ae(this[r], n, null, t);
				return n.join("");
			},
			filter: function(e) {
				return Array.prototype.filter.call(this, e);
			},
			indexOf: function(e) {
				return Array.prototype.indexOf.call(this, e);
			}
		}, j.prototype[Symbol.iterator] = function() {
			var e = this, t = 0;
			return {
				next: function() {
					return t < e.length ? {
						value: e[t++],
						done: !1
					} : { done: !0 };
				},
				return: function() {
					return { done: !0 };
				}
			};
		}, H.prototype.item = function(e) {
			return q(this), this[e] || null;
		}, E(H, j), W.prototype = {
			length: 0,
			item: j.prototype.item,
			getNamedItem: function(e) {
				this._ownerElement && this._ownerElement._isInHTMLDocumentAndNamespace() && (e = e.toLowerCase());
				for (var t = 0; t < this.length;) {
					var n = this[t];
					if (n.nodeName === e) return n;
					t++;
				}
				return null;
			},
			setNamedItem: function(e) {
				var t = e.ownerElement;
				if (t && t !== this._ownerElement) throw new m(m.INUSE_ATTRIBUTE_ERR);
				var n, r, o, i, a = (n = this, r = e.namespaceURI, o = e.localName, (i = V(n, r, !1)) && i[o] || null);
				return a === e ? e : (G(this._ownerElement, this, e, a), a);
			},
			setNamedItemNS: function(e) {
				return this.setNamedItem(e);
			},
			removeNamedItem: function(e) {
				var t = this.getNamedItem(e);
				if (!t) throw new m(m.NOT_FOUND_ERR, e);
				return Z(this._ownerElement, this, t), t;
			},
			removeNamedItemNS: function(e, t) {
				var n = this.getNamedItemNS(e, t);
				if (!n) throw new m(m.NOT_FOUND_ERR, e ? e + " : " + t : t);
				return Z(this._ownerElement, this, n), n;
			},
			getNamedItemNS: function(e, t) {
				e || (e = null);
				for (var n = 0; n < this.length;) {
					var r = this[n];
					if (r.localName === t && r.namespaceURI === e) return r;
					n++;
				}
				return null;
			}
		}, W.prototype[Symbol.iterator] = function() {
			var e = this, t = 0;
			return {
				next: function() {
					return t < e.length ? {
						value: e[t++],
						done: !1
					} : { done: !0 };
				},
				return: function() {
					return { done: !0 };
				}
			};
		}, Y.prototype = {
			hasFeature: function(e, t) {
				return !0;
			},
			createDocument: function(e, t, n) {
				var r = l.XML_APPLICATION;
				e === p.HTML ? r = l.XML_XHTML_APPLICATION : e === p.SVG && (r = l.XML_SVG_IMAGE);
				var o = new te(f, { contentType: r });
				if (o.implementation = this, o.childNodes = new j(), o.doctype = n || null, n && o.appendChild(n), t) {
					var i = o.createElementNS(e, t);
					o.appendChild(i);
				}
				return o;
			},
			createDocumentType: function(e, t, n, r) {
				k(e);
				var o = new ye(f);
				return o.name = e, o.nodeName = e, o.publicId = t || "", o.systemId = n || "", o.internalSubset = r || "", o.childNodes = new j(), o;
			},
			createHTMLDocument: function(e) {
				var t = new te(f, { contentType: l.HTML });
				if (t.implementation = this, t.childNodes = new j(), !1 !== e) {
					t.doctype = this.createDocumentType("html"), t.doctype.ownerDocument = t, t.appendChild(t.doctype);
					var n = t.createElement("html");
					t.appendChild(n);
					var r = t.createElement("head");
					if (n.appendChild(r), "string" == typeof e) {
						var o = t.createElement("title");
						o.appendChild(t.createTextNode(e)), r.appendChild(o);
					}
					n.appendChild(t.createElement("body"));
				}
				return t;
			}
		}, J.prototype = {
			firstChild: null,
			lastChild: null,
			previousSibling: null,
			nextSibling: null,
			parentNode: null,
			get parentElement() {
				return this.parentNode && this.parentNode.nodeType === this.ELEMENT_NODE ? this.parentNode : null;
			},
			childNodes: null,
			ownerDocument: null,
			nodeValue: null,
			namespaceURI: null,
			prefix: null,
			localName: null,
			baseURI: "about:blank",
			get isConnected() {
				var e = this.getRootNode();
				return e && e.nodeType === e.DOCUMENT_NODE;
			},
			contains: function(e) {
				if (!e) return !1;
				var t = e;
				do {
					if (this === t) return !0;
					t = t.parentNode;
				} while (t);
				return !1;
			},
			getRootNode: function(e) {
				var t = this;
				do {
					if (!t.parentNode) return t;
					t = t.parentNode;
				} while (t);
			},
			isEqualNode: function(e) {
				if (!e) return !1;
				for (var t = [{
					node: this,
					other: e
				}]; t.length > 0;) {
					var n = t.pop(), r = n.node, o = n.other;
					if (r.nodeType !== o.nodeType) return !1;
					switch (r.nodeType) {
						case r.DOCUMENT_TYPE_NODE:
							if (r.name !== o.name) return !1;
							if (r.publicId !== o.publicId) return !1;
							if (r.systemId !== o.systemId) return !1;
							break;
						case r.ELEMENT_NODE:
							if (r.namespaceURI !== o.namespaceURI) return !1;
							if (r.prefix !== o.prefix) return !1;
							if (r.localName !== o.localName) return !1;
							if (r.attributes.length !== o.attributes.length) return !1;
							for (var i = 0; i < r.attributes.length; i++) {
								var a = r.attributes.item(i), s = o.getAttributeNodeNS(a.namespaceURI, a.localName);
								if (!s) return !1;
								t.push({
									node: a,
									other: s
								});
							}
							break;
						case r.ATTRIBUTE_NODE:
							if (r.namespaceURI !== o.namespaceURI) return !1;
							if (r.localName !== o.localName) return !1;
							if (r.value !== o.value) return !1;
							break;
						case r.PROCESSING_INSTRUCTION_NODE:
							if (r.target !== o.target || r.data !== o.data) return !1;
							break;
						case r.TEXT_NODE:
						case r.CDATA_SECTION_NODE:
						case r.COMMENT_NODE: if (r.data !== o.data) return !1;
					}
					if (r.childNodes.length !== o.childNodes.length) return !1;
					for (i = r.childNodes.length - 1; i >= 0; i--) t.push({
						node: r.childNodes[i],
						other: o.childNodes[i]
					});
				}
				return !0;
			},
			isSameNode: function(e) {
				return this === e;
			},
			insertBefore: function(e, t) {
				return fe(this, e, t);
			},
			replaceChild: function(e, t) {
				fe(this, e, t, pe), t && this.removeChild(t);
			},
			removeChild: function(e) {
				return oe(this, e);
			},
			appendChild: function(e) {
				return this.insertBefore(e, null);
			},
			hasChildNodes: function() {
				return null != this.firstChild;
			},
			cloneNode: function(e) {
				return _e(this.ownerDocument || this, this, e);
			},
			normalize: function() {
				ee(this, null, { enter: function(e) {
					for (var t = e.firstChild; t;) {
						var n = t.nextSibling;
						if (null !== n && n.nodeType === $ && t.nodeType === $) {
							for (var r = [], o = n; null !== o && o.nodeType === $;) r.push(o.data), o = o.nextSibling;
							for (var i = t.nextSibling; i !== o;) {
								var a = i.nextSibling;
								i.parentNode = null, i.previousSibling = null, i.nextSibling = null, i = a;
							}
							t.nextSibling = o, null !== o ? o.previousSibling = t : e.lastChild = t, t.appendData(r.join("")), re(e.ownerDocument, e), t = o;
						} else t = n;
					}
					return !0;
				} });
			},
			isSupported: function(e, t) {
				return this.ownerDocument.implementation.hasFeature(e, t);
			},
			lookupPrefix: function(e) {
				for (var t = this; t;) {
					var n = t._nsMap;
					if (n) {
						for (var r in n) if (o(n, r) && n[r] === e) return r;
					}
					t = t.nodeType == C ? t.ownerDocument : t.parentNode;
				}
				return null;
			},
			lookupNamespaceURI: function(e) {
				for (var t = this; t;) {
					var n = t._nsMap;
					if (n && o(n, e)) return n[e];
					t = t.nodeType == C ? t.ownerDocument : t.parentNode;
				}
				return null;
			},
			isDefaultNamespace: function(e) {
				return null == this.lookupPrefix(e);
			},
			compareDocumentPosition: function(e) {
				if (this === e) return 0;
				var t = e, n = this, r = null, o = null;
				if (t instanceof me && (t = (r = t).ownerElement), n instanceof me && (n = (o = n).ownerElement, r && t && n === t)) for (var i, a = 0; i = n.attributes[a]; a++) {
					if (i === r) return B.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC + B.DOCUMENT_POSITION_PRECEDING;
					if (i === o) return B.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC + B.DOCUMENT_POSITION_FOLLOWING;
				}
				if (!t || !n || n.ownerDocument !== t.ownerDocument) return B.DOCUMENT_POSITION_DISCONNECTED + B.DOCUMENT_POSITION_IMPLEMENTATION_SPECIFIC + (z(n.ownerDocument) > z(t.ownerDocument) ? B.DOCUMENT_POSITION_FOLLOWING : B.DOCUMENT_POSITION_PRECEDING);
				if (o && t === n) return B.DOCUMENT_POSITION_CONTAINS + B.DOCUMENT_POSITION_PRECEDING;
				if (r && t === n) return B.DOCUMENT_POSITION_CONTAINED_BY + B.DOCUMENT_POSITION_FOLLOWING;
				for (var s = [], l = t.parentNode; l;) {
					if (!o && l === n) return B.DOCUMENT_POSITION_CONTAINED_BY + B.DOCUMENT_POSITION_FOLLOWING;
					s.push(l), l = l.parentNode;
				}
				s.reverse();
				for (var c = [], u = n.parentNode; u;) {
					if (!r && u === t) return B.DOCUMENT_POSITION_CONTAINS + B.DOCUMENT_POSITION_PRECEDING;
					c.push(u), u = u.parentNode;
				}
				c.reverse();
				var d = U(s, c);
				for (var p in d.childNodes) {
					var f = d.childNodes[p];
					if (f === n) return B.DOCUMENT_POSITION_FOLLOWING;
					if (f === t) return B.DOCUMENT_POSITION_PRECEDING;
					if (c.indexOf(f) >= 0) return B.DOCUMENT_POSITION_FOLLOWING;
					if (s.indexOf(f) >= 0) return B.DOCUMENT_POSITION_PRECEDING;
				}
				return 0;
			}
		}, N(I, J), N(I, J.prototype), N(B, J), N(B, J.prototype), ee.STOP = Symbol("walkDOM.STOP"), ee.ENTER = 0, ee.EXIT = 1, te.prototype = {
			implementation: null,
			nodeName: "#document",
			nodeType: D,
			doctype: null,
			documentElement: null,
			_inc: 1,
			insertBefore: function(e, t) {
				if (e.nodeType === O) {
					for (var n = e.firstChild; n;) {
						var r = n.nextSibling;
						this.insertBefore(n, t), n = r;
					}
					return e;
				}
				return fe(this, e, t), e.ownerDocument = this, null === this.documentElement && e.nodeType === T && (this.documentElement = e), e;
			},
			removeChild: function(e) {
				var t = oe(this, e);
				return t === this.documentElement && (this.documentElement = null), t;
			},
			replaceChild: function(e, t) {
				fe(this, e, t, pe), e.ownerDocument = this, t && this.removeChild(t), ae(e) && (this.documentElement = e);
			},
			importNode: function(e, t) {
				return function(e, t, n) {
					var r;
					return ee(t, null, { enter: function(t, o) {
						var i = t.cloneNode(!1);
						return i.ownerDocument = e, i.parentNode = null, null === o ? r = i : o.appendChild(i), t.nodeType === C || n ? i : null;
					} }), r;
				}(this, e, t);
			},
			getElementById: function(e) {
				var t = null;
				return K(this.documentElement, function(n) {
					if (n.nodeType == T && n.getAttribute("id") == e) return t = n, !0;
				}), t;
			},
			createElement: function(e) {
				var t = new he(f);
				return t.ownerDocument = this, "html" === this.type && (e = e.toLowerCase()), r(this.contentType) && (t.namespaceURI = p.HTML), t.nodeName = e, t.tagName = e, t.localName = e, t.childNodes = new j(), (t.attributes = new W())._ownerElement = t, t;
			},
			createDocumentFragment: function() {
				var e = new Ne(f);
				return e.ownerDocument = this, e.childNodes = new j(), e;
			},
			createTextNode: function(e) {
				var t = new we(f);
				return t.ownerDocument = this, t.childNodes = new j(), t.appendData(e), t;
			},
			createComment: function(e) {
				var t = new be(f);
				return t.ownerDocument = this, t.childNodes = new j(), t.appendData(e), t;
			},
			createCDATASection: function(e) {
				if (-1 !== e.indexOf("]]>")) throw new m(m.INVALID_CHARACTER_ERR, "data contains \"]]>\"");
				var t = new ve(f);
				return t.ownerDocument = this, t.childNodes = new j(), t.appendData(e), t;
			},
			createProcessingInstruction: function(e, t) {
				var n = new Ee(f);
				return n.ownerDocument = this, n.childNodes = new j(), n.nodeName = n.target = e, n.nodeValue = n.data = t, n;
			},
			createAttribute: function(e) {
				if (!w.QName_exact.test(e)) throw new m(m.INVALID_CHARACTER_ERR, "invalid character in name \"" + e + "\"");
				return "html" === this.type && (e = e.toLowerCase()), this._createAttribute(e);
			},
			_createAttribute: function(e) {
				var t = new me(f);
				return t.ownerDocument = this, t.childNodes = new j(), t.name = e, t.nodeName = e, t.localName = e, t.specified = !0, t;
			},
			createEntityReference: function(e) {
				if (!w.Name_exact.test(e)) throw new m(m.INVALID_CHARACTER_ERR, "not a valid xml name \"" + e + "\"");
				if ("html" === this.type) throw new m("document is an html document", g.NotSupportedError);
				var t = new Se(f);
				return t.ownerDocument = this, t.childNodes = new j(), t.nodeName = e, t;
			},
			createElementNS: function(e, t) {
				var n = S(e, t), r = new he(f), o = r.attributes = new W();
				return r.childNodes = new j(), r.ownerDocument = this, r.nodeName = t, r.tagName = t, r.namespaceURI = n[0], r.prefix = n[1], r.localName = n[2], o._ownerElement = r, r;
			},
			createAttributeNS: function(e, t) {
				var n = S(e, t), r = new me(f);
				return r.ownerDocument = this, r.childNodes = new j(), r.nodeName = t, r.name = t, r.specified = !0, r.namespaceURI = n[0], r.prefix = n[1], r.localName = n[2], r;
			}
		}, E(te, J), he.prototype = {
			nodeType: T,
			attributes: null,
			getQualifiedName: function() {
				return this.prefix ? this.prefix + ":" + this.localName : this.localName;
			},
			_isInHTMLDocumentAndNamespace: function() {
				return "html" === this.ownerDocument.type && this.namespaceURI === p.HTML;
			},
			hasAttributes: function() {
				return !(!this.attributes || !this.attributes.length);
			},
			hasAttribute: function(e) {
				return !!this.getAttributeNode(e);
			},
			getAttribute: function(e) {
				var t = this.getAttributeNode(e);
				return t ? t.value : null;
			},
			getAttributeNode: function(e) {
				return this._isInHTMLDocumentAndNamespace() && (e = e.toLowerCase()), this.attributes.getNamedItem(e);
			},
			setAttribute: function(e, t) {
				this._isInHTMLDocumentAndNamespace() && (e = e.toLowerCase());
				var n = this.getAttributeNode(e);
				n ? n.value = n.nodeValue = "" + t : ((n = this.ownerDocument._createAttribute(e)).value = n.nodeValue = "" + t, this.setAttributeNode(n));
			},
			removeAttribute: function(e) {
				var t = this.getAttributeNode(e);
				t && this.removeAttributeNode(t);
			},
			setAttributeNode: function(e) {
				return this.attributes.setNamedItem(e);
			},
			setAttributeNodeNS: function(e) {
				return this.attributes.setNamedItemNS(e);
			},
			removeAttributeNode: function(e) {
				return this.attributes.removeNamedItem(e.nodeName);
			},
			removeAttributeNS: function(e, t) {
				var n = this.getAttributeNodeNS(e, t);
				n && this.removeAttributeNode(n);
			},
			hasAttributeNS: function(e, t) {
				return null != this.getAttributeNodeNS(e, t);
			},
			getAttributeNS: function(e, t) {
				var n = this.getAttributeNodeNS(e, t);
				return n ? n.value : null;
			},
			setAttributeNS: function(e, t, n) {
				var r = S(e, t)[2], o = this.getAttributeNodeNS(e, r);
				o ? o.value = o.nodeValue = "" + n : ((o = this.ownerDocument.createAttributeNS(e, t)).value = o.nodeValue = "" + n, this.setAttributeNode(o));
			},
			getAttributeNodeNS: function(e, t) {
				return this.attributes.getNamedItemNS(e, t);
			},
			getElementsByClassName: function(e) {
				var t = x(e);
				return new H(this, function(n) {
					var r = [];
					return t.length > 0 && K(n, function(o) {
						if (o !== n && o.nodeType === T) {
							var i = o.getAttribute("class");
							if (i) {
								var a = e === i;
								if (!a) {
									var s = x(i);
									a = t.every((l = s, function(e) {
										return l && -1 !== l.indexOf(e);
									}));
								}
								a && r.push(o);
							}
						}
						var l;
					}), r;
				});
			},
			getElementsByTagName: function(e) {
				var t = "html" === (this.nodeType === D ? this : this.ownerDocument).type, n = e.toLowerCase();
				return new H(this, function(r) {
					var o = [];
					return K(r, function(i) {
						i !== r && i.nodeType === T && ("*" === e || i.getQualifiedName() === (t && i.namespaceURI === p.HTML ? n : e)) && o.push(i);
					}), o;
				});
			},
			getElementsByTagNameNS: function(e, t) {
				return new H(this, function(n) {
					var r = [];
					return K(n, function(o) {
						o === n || o.nodeType !== T || "*" !== e && o.namespaceURI !== e || "*" !== t && o.localName != t || r.push(o);
					}), r;
				});
			}
		}, te.prototype.getElementsByClassName = he.prototype.getElementsByClassName, te.prototype.getElementsByTagName = he.prototype.getElementsByTagName, te.prototype.getElementsByTagNameNS = he.prototype.getElementsByTagNameNS, E(he, J), me.prototype.nodeType = C, E(me, J), ge.prototype = {
			data: "",
			substringData: function(e, t) {
				return this.data.substring(e, e + t);
			},
			appendData: function(e) {
				e = this.data + e, this.nodeValue = this.data = e, this.length = e.length;
			},
			insertData: function(e, t) {
				this.replaceData(e, 0, t);
			},
			deleteData: function(e, t) {
				this.replaceData(e, t, "");
			},
			replaceData: function(e, t, n) {
				n = this.data.substring(0, e) + n + this.data.substring(e + t), this.nodeValue = this.data = n, this.length = n.length;
			}
		}, E(ge, J), we.prototype = {
			nodeName: "#text",
			nodeType: $,
			splitText: function(e) {
				var t = this.data, n = t.substring(e);
				t = t.substring(0, e), this.data = this.nodeValue = t, this.length = t.length;
				var r = this.ownerDocument.createTextNode(n);
				return this.parentNode && this.parentNode.insertBefore(r, this.nextSibling), r;
			}
		}, E(we, ge), be.prototype = {
			nodeName: "#comment",
			nodeType: M
		}, E(be, ge), ve.prototype = {
			nodeName: "#cdata-section",
			nodeType: A
		}, E(ve, we), ye.prototype.nodeType = L, E(ye, J), xe.prototype.nodeType = F, E(xe, J), ke.prototype.nodeType = P, E(ke, J), Se.prototype.nodeType = _, E(Se, J), Ne.prototype.nodeName = "#document-fragment", Ne.prototype.nodeType = O, E(Ne, J), Ee.prototype.nodeType = R, E(Ee, ge), Ie.prototype.serializeToString = function(e, t) {
			return Te.call(e, t);
		}, J.prototype.toString = Te;
		try {
			Object.defineProperty && (Object.defineProperty(H.prototype, "length", { get: function() {
				return q(this), this.$$length;
			} }), Object.defineProperty(J.prototype, "textContent", {
				get: function() {
					if (this.nodeType === T || this.nodeType === O) {
						var e = [];
						return ee(this, null, { enter: function(t) {
							return t.nodeType === T || t.nodeType === O || (t.nodeType === R || t.nodeType === M ? null : void e.push(t.nodeValue));
						} }), e.join("");
					}
					return this.nodeValue;
				},
				set: function(e) {
					switch (this.nodeType) {
						case T:
						case O:
							for (; this.firstChild;) this.removeChild(this.firstChild);
							(e || String(e)) && this.appendChild(this.ownerDocument.createTextNode(e));
							break;
						default: this.data = e, this.value = e, this.nodeValue = e;
					}
				}
			}), Object.defineProperty(ge.prototype, "data", {
				get: function() {
					return null != this._data ? this._data : "";
				},
				set: function(e) {
					this._data = e, this.length = "string" == typeof e ? e.length : 0;
				}
			}), Object.defineProperty(ge.prototype, "nodeValue", {
				get: function() {
					return this.data;
				},
				set: function(e) {
					this.data = e;
				},
				enumerable: !0,
				configurable: !0
			}), Object.defineProperty(he.prototype, "children", { get: function() {
				return new H(this, Re);
			} }), Object.defineProperty(te.prototype, "children", { get: function() {
				return new H(this, Re);
			} }), Object.defineProperty(Ne.prototype, "children", { get: function() {
				return new H(this, Re);
			} }), Pe = function(e, t, n) {
				e["$$" + t] = n;
			});
		} catch (Me) {}
		e._updateLiveList = q, e.Attr = me, e.CDATASection = ve, e.CharacterData = ge, e.Comment = be, e.Document = te, e.DocumentFragment = Ne, e.DocumentType = ye, e.DOMImplementation = Y, e.Element = he, e.Entity = ke, e.EntityReference = Se, e.LiveNodeList = H, e.NamedNodeMap = W, e.Node = J, e.NodeList = j, e.Notation = xe, e.Text = we, e.ProcessingInstruction = Ee, e.walkDOM = ee, e.XMLSerializer = Ie;
	}), f = a((e) => {
		var t = c().freeze;
		e.XML_ENTITIES = t({
			amp: "&",
			apos: "'",
			gt: ">",
			lt: "<",
			quot: "\""
		}), e.HTML_ENTITIES = t({
			Aacute: "Á",
			aacute: "á",
			Abreve: "Ă",
			abreve: "ă",
			ac: "∾",
			acd: "∿",
			acE: "∾̳",
			Acirc: "Â",
			acirc: "â",
			acute: "´",
			Acy: "А",
			acy: "а",
			AElig: "Æ",
			aelig: "æ",
			af: "⁡",
			Afr: "𝔄",
			afr: "𝔞",
			Agrave: "À",
			agrave: "à",
			alefsym: "ℵ",
			aleph: "ℵ",
			Alpha: "Α",
			alpha: "α",
			Amacr: "Ā",
			amacr: "ā",
			amalg: "⨿",
			AMP: "&",
			amp: "&",
			And: "⩓",
			and: "∧",
			andand: "⩕",
			andd: "⩜",
			andslope: "⩘",
			andv: "⩚",
			ang: "∠",
			ange: "⦤",
			angle: "∠",
			angmsd: "∡",
			angmsdaa: "⦨",
			angmsdab: "⦩",
			angmsdac: "⦪",
			angmsdad: "⦫",
			angmsdae: "⦬",
			angmsdaf: "⦭",
			angmsdag: "⦮",
			angmsdah: "⦯",
			angrt: "∟",
			angrtvb: "⊾",
			angrtvbd: "⦝",
			angsph: "∢",
			angst: "Å",
			angzarr: "⍼",
			Aogon: "Ą",
			aogon: "ą",
			Aopf: "𝔸",
			aopf: "𝕒",
			ap: "≈",
			apacir: "⩯",
			apE: "⩰",
			ape: "≊",
			apid: "≋",
			apos: "'",
			ApplyFunction: "⁡",
			approx: "≈",
			approxeq: "≊",
			Aring: "Å",
			aring: "å",
			Ascr: "𝒜",
			ascr: "𝒶",
			Assign: "≔",
			ast: "*",
			asymp: "≈",
			asympeq: "≍",
			Atilde: "Ã",
			atilde: "ã",
			Auml: "Ä",
			auml: "ä",
			awconint: "∳",
			awint: "⨑",
			backcong: "≌",
			backepsilon: "϶",
			backprime: "‵",
			backsim: "∽",
			backsimeq: "⋍",
			Backslash: "∖",
			Barv: "⫧",
			barvee: "⊽",
			Barwed: "⌆",
			barwed: "⌅",
			barwedge: "⌅",
			bbrk: "⎵",
			bbrktbrk: "⎶",
			bcong: "≌",
			Bcy: "Б",
			bcy: "б",
			bdquo: "„",
			becaus: "∵",
			Because: "∵",
			because: "∵",
			bemptyv: "⦰",
			bepsi: "϶",
			bernou: "ℬ",
			Bernoullis: "ℬ",
			Beta: "Β",
			beta: "β",
			beth: "ℶ",
			between: "≬",
			Bfr: "𝔅",
			bfr: "𝔟",
			bigcap: "⋂",
			bigcirc: "◯",
			bigcup: "⋃",
			bigodot: "⨀",
			bigoplus: "⨁",
			bigotimes: "⨂",
			bigsqcup: "⨆",
			bigstar: "★",
			bigtriangledown: "▽",
			bigtriangleup: "△",
			biguplus: "⨄",
			bigvee: "⋁",
			bigwedge: "⋀",
			bkarow: "⤍",
			blacklozenge: "⧫",
			blacksquare: "▪",
			blacktriangle: "▴",
			blacktriangledown: "▾",
			blacktriangleleft: "◂",
			blacktriangleright: "▸",
			blank: "␣",
			blk12: "▒",
			blk14: "░",
			blk34: "▓",
			block: "█",
			bne: "=⃥",
			bnequiv: "≡⃥",
			bNot: "⫭",
			bnot: "⌐",
			Bopf: "𝔹",
			bopf: "𝕓",
			bot: "⊥",
			bottom: "⊥",
			bowtie: "⋈",
			boxbox: "⧉",
			boxDL: "╗",
			boxDl: "╖",
			boxdL: "╕",
			boxdl: "┐",
			boxDR: "╔",
			boxDr: "╓",
			boxdR: "╒",
			boxdr: "┌",
			boxH: "═",
			boxh: "─",
			boxHD: "╦",
			boxHd: "╤",
			boxhD: "╥",
			boxhd: "┬",
			boxHU: "╩",
			boxHu: "╧",
			boxhU: "╨",
			boxhu: "┴",
			boxminus: "⊟",
			boxplus: "⊞",
			boxtimes: "⊠",
			boxUL: "╝",
			boxUl: "╜",
			boxuL: "╛",
			boxul: "┘",
			boxUR: "╚",
			boxUr: "╙",
			boxuR: "╘",
			boxur: "└",
			boxV: "║",
			boxv: "│",
			boxVH: "╬",
			boxVh: "╫",
			boxvH: "╪",
			boxvh: "┼",
			boxVL: "╣",
			boxVl: "╢",
			boxvL: "╡",
			boxvl: "┤",
			boxVR: "╠",
			boxVr: "╟",
			boxvR: "╞",
			boxvr: "├",
			bprime: "‵",
			Breve: "˘",
			breve: "˘",
			brvbar: "¦",
			Bscr: "ℬ",
			bscr: "𝒷",
			bsemi: "⁏",
			bsim: "∽",
			bsime: "⋍",
			bsol: "\\",
			bsolb: "⧅",
			bsolhsub: "⟈",
			bull: "•",
			bullet: "•",
			bump: "≎",
			bumpE: "⪮",
			bumpe: "≏",
			Bumpeq: "≎",
			bumpeq: "≏",
			Cacute: "Ć",
			cacute: "ć",
			Cap: "⋒",
			cap: "∩",
			capand: "⩄",
			capbrcup: "⩉",
			capcap: "⩋",
			capcup: "⩇",
			capdot: "⩀",
			CapitalDifferentialD: "ⅅ",
			caps: "∩︀",
			caret: "⁁",
			caron: "ˇ",
			Cayleys: "ℭ",
			ccaps: "⩍",
			Ccaron: "Č",
			ccaron: "č",
			Ccedil: "Ç",
			ccedil: "ç",
			Ccirc: "Ĉ",
			ccirc: "ĉ",
			Cconint: "∰",
			ccups: "⩌",
			ccupssm: "⩐",
			Cdot: "Ċ",
			cdot: "ċ",
			cedil: "¸",
			Cedilla: "¸",
			cemptyv: "⦲",
			cent: "¢",
			CenterDot: "·",
			centerdot: "·",
			Cfr: "ℭ",
			cfr: "𝔠",
			CHcy: "Ч",
			chcy: "ч",
			check: "✓",
			checkmark: "✓",
			Chi: "Χ",
			chi: "χ",
			cir: "○",
			circ: "ˆ",
			circeq: "≗",
			circlearrowleft: "↺",
			circlearrowright: "↻",
			circledast: "⊛",
			circledcirc: "⊚",
			circleddash: "⊝",
			CircleDot: "⊙",
			circledR: "®",
			circledS: "Ⓢ",
			CircleMinus: "⊖",
			CirclePlus: "⊕",
			CircleTimes: "⊗",
			cirE: "⧃",
			cire: "≗",
			cirfnint: "⨐",
			cirmid: "⫯",
			cirscir: "⧂",
			ClockwiseContourIntegral: "∲",
			CloseCurlyDoubleQuote: "”",
			CloseCurlyQuote: "’",
			clubs: "♣",
			clubsuit: "♣",
			Colon: "∷",
			colon: ":",
			Colone: "⩴",
			colone: "≔",
			coloneq: "≔",
			comma: ",",
			commat: "@",
			comp: "∁",
			compfn: "∘",
			complement: "∁",
			complexes: "ℂ",
			cong: "≅",
			congdot: "⩭",
			Congruent: "≡",
			Conint: "∯",
			conint: "∮",
			ContourIntegral: "∮",
			Copf: "ℂ",
			copf: "𝕔",
			coprod: "∐",
			Coproduct: "∐",
			COPY: "©",
			copy: "©",
			copysr: "℗",
			CounterClockwiseContourIntegral: "∳",
			crarr: "↵",
			Cross: "⨯",
			cross: "✗",
			Cscr: "𝒞",
			cscr: "𝒸",
			csub: "⫏",
			csube: "⫑",
			csup: "⫐",
			csupe: "⫒",
			ctdot: "⋯",
			cudarrl: "⤸",
			cudarrr: "⤵",
			cuepr: "⋞",
			cuesc: "⋟",
			cularr: "↶",
			cularrp: "⤽",
			Cup: "⋓",
			cup: "∪",
			cupbrcap: "⩈",
			CupCap: "≍",
			cupcap: "⩆",
			cupcup: "⩊",
			cupdot: "⊍",
			cupor: "⩅",
			cups: "∪︀",
			curarr: "↷",
			curarrm: "⤼",
			curlyeqprec: "⋞",
			curlyeqsucc: "⋟",
			curlyvee: "⋎",
			curlywedge: "⋏",
			curren: "¤",
			curvearrowleft: "↶",
			curvearrowright: "↷",
			cuvee: "⋎",
			cuwed: "⋏",
			cwconint: "∲",
			cwint: "∱",
			cylcty: "⌭",
			Dagger: "‡",
			dagger: "†",
			daleth: "ℸ",
			Darr: "↡",
			dArr: "⇓",
			darr: "↓",
			dash: "‐",
			Dashv: "⫤",
			dashv: "⊣",
			dbkarow: "⤏",
			dblac: "˝",
			Dcaron: "Ď",
			dcaron: "ď",
			Dcy: "Д",
			dcy: "д",
			DD: "ⅅ",
			dd: "ⅆ",
			ddagger: "‡",
			ddarr: "⇊",
			DDotrahd: "⤑",
			ddotseq: "⩷",
			deg: "°",
			Del: "∇",
			Delta: "Δ",
			delta: "δ",
			demptyv: "⦱",
			dfisht: "⥿",
			Dfr: "𝔇",
			dfr: "𝔡",
			dHar: "⥥",
			dharl: "⇃",
			dharr: "⇂",
			DiacriticalAcute: "´",
			DiacriticalDot: "˙",
			DiacriticalDoubleAcute: "˝",
			DiacriticalGrave: "`",
			DiacriticalTilde: "˜",
			diam: "⋄",
			Diamond: "⋄",
			diamond: "⋄",
			diamondsuit: "♦",
			diams: "♦",
			die: "¨",
			DifferentialD: "ⅆ",
			digamma: "ϝ",
			disin: "⋲",
			div: "÷",
			divide: "÷",
			divideontimes: "⋇",
			divonx: "⋇",
			DJcy: "Ђ",
			djcy: "ђ",
			dlcorn: "⌞",
			dlcrop: "⌍",
			dollar: "$",
			Dopf: "𝔻",
			dopf: "𝕕",
			Dot: "¨",
			dot: "˙",
			DotDot: "⃜",
			doteq: "≐",
			doteqdot: "≑",
			DotEqual: "≐",
			dotminus: "∸",
			dotplus: "∔",
			dotsquare: "⊡",
			doublebarwedge: "⌆",
			DoubleContourIntegral: "∯",
			DoubleDot: "¨",
			DoubleDownArrow: "⇓",
			DoubleLeftArrow: "⇐",
			DoubleLeftRightArrow: "⇔",
			DoubleLeftTee: "⫤",
			DoubleLongLeftArrow: "⟸",
			DoubleLongLeftRightArrow: "⟺",
			DoubleLongRightArrow: "⟹",
			DoubleRightArrow: "⇒",
			DoubleRightTee: "⊨",
			DoubleUpArrow: "⇑",
			DoubleUpDownArrow: "⇕",
			DoubleVerticalBar: "∥",
			DownArrow: "↓",
			Downarrow: "⇓",
			downarrow: "↓",
			DownArrowBar: "⤓",
			DownArrowUpArrow: "⇵",
			DownBreve: "̑",
			downdownarrows: "⇊",
			downharpoonleft: "⇃",
			downharpoonright: "⇂",
			DownLeftRightVector: "⥐",
			DownLeftTeeVector: "⥞",
			DownLeftVector: "↽",
			DownLeftVectorBar: "⥖",
			DownRightTeeVector: "⥟",
			DownRightVector: "⇁",
			DownRightVectorBar: "⥗",
			DownTee: "⊤",
			DownTeeArrow: "↧",
			drbkarow: "⤐",
			drcorn: "⌟",
			drcrop: "⌌",
			Dscr: "𝒟",
			dscr: "𝒹",
			DScy: "Ѕ",
			dscy: "ѕ",
			dsol: "⧶",
			Dstrok: "Đ",
			dstrok: "đ",
			dtdot: "⋱",
			dtri: "▿",
			dtrif: "▾",
			duarr: "⇵",
			duhar: "⥯",
			dwangle: "⦦",
			DZcy: "Џ",
			dzcy: "џ",
			dzigrarr: "⟿",
			Eacute: "É",
			eacute: "é",
			easter: "⩮",
			Ecaron: "Ě",
			ecaron: "ě",
			ecir: "≖",
			Ecirc: "Ê",
			ecirc: "ê",
			ecolon: "≕",
			Ecy: "Э",
			ecy: "э",
			eDDot: "⩷",
			Edot: "Ė",
			eDot: "≑",
			edot: "ė",
			ee: "ⅇ",
			efDot: "≒",
			Efr: "𝔈",
			efr: "𝔢",
			eg: "⪚",
			Egrave: "È",
			egrave: "è",
			egs: "⪖",
			egsdot: "⪘",
			el: "⪙",
			Element: "∈",
			elinters: "⏧",
			ell: "ℓ",
			els: "⪕",
			elsdot: "⪗",
			Emacr: "Ē",
			emacr: "ē",
			empty: "∅",
			emptyset: "∅",
			EmptySmallSquare: "◻",
			emptyv: "∅",
			EmptyVerySmallSquare: "▫",
			emsp: " ",
			emsp13: " ",
			emsp14: " ",
			ENG: "Ŋ",
			eng: "ŋ",
			ensp: " ",
			Eogon: "Ę",
			eogon: "ę",
			Eopf: "𝔼",
			eopf: "𝕖",
			epar: "⋕",
			eparsl: "⧣",
			eplus: "⩱",
			epsi: "ε",
			Epsilon: "Ε",
			epsilon: "ε",
			epsiv: "ϵ",
			eqcirc: "≖",
			eqcolon: "≕",
			eqsim: "≂",
			eqslantgtr: "⪖",
			eqslantless: "⪕",
			Equal: "⩵",
			equals: "=",
			EqualTilde: "≂",
			equest: "≟",
			Equilibrium: "⇌",
			equiv: "≡",
			equivDD: "⩸",
			eqvparsl: "⧥",
			erarr: "⥱",
			erDot: "≓",
			Escr: "ℰ",
			escr: "ℯ",
			esdot: "≐",
			Esim: "⩳",
			esim: "≂",
			Eta: "Η",
			eta: "η",
			ETH: "Ð",
			eth: "ð",
			Euml: "Ë",
			euml: "ë",
			euro: "€",
			excl: "!",
			exist: "∃",
			Exists: "∃",
			expectation: "ℰ",
			ExponentialE: "ⅇ",
			exponentiale: "ⅇ",
			fallingdotseq: "≒",
			Fcy: "Ф",
			fcy: "ф",
			female: "♀",
			ffilig: "ﬃ",
			fflig: "ﬀ",
			ffllig: "ﬄ",
			Ffr: "𝔉",
			ffr: "𝔣",
			filig: "ﬁ",
			FilledSmallSquare: "◼",
			FilledVerySmallSquare: "▪",
			fjlig: "fj",
			flat: "♭",
			fllig: "ﬂ",
			fltns: "▱",
			fnof: "ƒ",
			Fopf: "𝔽",
			fopf: "𝕗",
			ForAll: "∀",
			forall: "∀",
			fork: "⋔",
			forkv: "⫙",
			Fouriertrf: "ℱ",
			fpartint: "⨍",
			frac12: "½",
			frac13: "⅓",
			frac14: "¼",
			frac15: "⅕",
			frac16: "⅙",
			frac18: "⅛",
			frac23: "⅔",
			frac25: "⅖",
			frac34: "¾",
			frac35: "⅗",
			frac38: "⅜",
			frac45: "⅘",
			frac56: "⅚",
			frac58: "⅝",
			frac78: "⅞",
			frasl: "⁄",
			frown: "⌢",
			Fscr: "ℱ",
			fscr: "𝒻",
			gacute: "ǵ",
			Gamma: "Γ",
			gamma: "γ",
			Gammad: "Ϝ",
			gammad: "ϝ",
			gap: "⪆",
			Gbreve: "Ğ",
			gbreve: "ğ",
			Gcedil: "Ģ",
			Gcirc: "Ĝ",
			gcirc: "ĝ",
			Gcy: "Г",
			gcy: "г",
			Gdot: "Ġ",
			gdot: "ġ",
			gE: "≧",
			ge: "≥",
			gEl: "⪌",
			gel: "⋛",
			geq: "≥",
			geqq: "≧",
			geqslant: "⩾",
			ges: "⩾",
			gescc: "⪩",
			gesdot: "⪀",
			gesdoto: "⪂",
			gesdotol: "⪄",
			gesl: "⋛︀",
			gesles: "⪔",
			Gfr: "𝔊",
			gfr: "𝔤",
			Gg: "⋙",
			gg: "≫",
			ggg: "⋙",
			gimel: "ℷ",
			GJcy: "Ѓ",
			gjcy: "ѓ",
			gl: "≷",
			gla: "⪥",
			glE: "⪒",
			glj: "⪤",
			gnap: "⪊",
			gnapprox: "⪊",
			gnE: "≩",
			gne: "⪈",
			gneq: "⪈",
			gneqq: "≩",
			gnsim: "⋧",
			Gopf: "𝔾",
			gopf: "𝕘",
			grave: "`",
			GreaterEqual: "≥",
			GreaterEqualLess: "⋛",
			GreaterFullEqual: "≧",
			GreaterGreater: "⪢",
			GreaterLess: "≷",
			GreaterSlantEqual: "⩾",
			GreaterTilde: "≳",
			Gscr: "𝒢",
			gscr: "ℊ",
			gsim: "≳",
			gsime: "⪎",
			gsiml: "⪐",
			Gt: "≫",
			GT: ">",
			gt: ">",
			gtcc: "⪧",
			gtcir: "⩺",
			gtdot: "⋗",
			gtlPar: "⦕",
			gtquest: "⩼",
			gtrapprox: "⪆",
			gtrarr: "⥸",
			gtrdot: "⋗",
			gtreqless: "⋛",
			gtreqqless: "⪌",
			gtrless: "≷",
			gtrsim: "≳",
			gvertneqq: "≩︀",
			gvnE: "≩︀",
			Hacek: "ˇ",
			hairsp: " ",
			half: "½",
			hamilt: "ℋ",
			HARDcy: "Ъ",
			hardcy: "ъ",
			hArr: "⇔",
			harr: "↔",
			harrcir: "⥈",
			harrw: "↭",
			Hat: "^",
			hbar: "ℏ",
			Hcirc: "Ĥ",
			hcirc: "ĥ",
			hearts: "♥",
			heartsuit: "♥",
			hellip: "…",
			hercon: "⊹",
			Hfr: "ℌ",
			hfr: "𝔥",
			HilbertSpace: "ℋ",
			hksearow: "⤥",
			hkswarow: "⤦",
			hoarr: "⇿",
			homtht: "∻",
			hookleftarrow: "↩",
			hookrightarrow: "↪",
			Hopf: "ℍ",
			hopf: "𝕙",
			horbar: "―",
			HorizontalLine: "─",
			Hscr: "ℋ",
			hscr: "𝒽",
			hslash: "ℏ",
			Hstrok: "Ħ",
			hstrok: "ħ",
			HumpDownHump: "≎",
			HumpEqual: "≏",
			hybull: "⁃",
			hyphen: "‐",
			Iacute: "Í",
			iacute: "í",
			ic: "⁣",
			Icirc: "Î",
			icirc: "î",
			Icy: "И",
			icy: "и",
			Idot: "İ",
			IEcy: "Е",
			iecy: "е",
			iexcl: "¡",
			iff: "⇔",
			Ifr: "ℑ",
			ifr: "𝔦",
			Igrave: "Ì",
			igrave: "ì",
			ii: "ⅈ",
			iiiint: "⨌",
			iiint: "∭",
			iinfin: "⧜",
			iiota: "℩",
			IJlig: "Ĳ",
			ijlig: "ĳ",
			Im: "ℑ",
			Imacr: "Ī",
			imacr: "ī",
			image: "ℑ",
			ImaginaryI: "ⅈ",
			imagline: "ℐ",
			imagpart: "ℑ",
			imath: "ı",
			imof: "⊷",
			imped: "Ƶ",
			Implies: "⇒",
			in: "∈",
			incare: "℅",
			infin: "∞",
			infintie: "⧝",
			inodot: "ı",
			Int: "∬",
			int: "∫",
			intcal: "⊺",
			integers: "ℤ",
			Integral: "∫",
			intercal: "⊺",
			Intersection: "⋂",
			intlarhk: "⨗",
			intprod: "⨼",
			InvisibleComma: "⁣",
			InvisibleTimes: "⁢",
			IOcy: "Ё",
			iocy: "ё",
			Iogon: "Į",
			iogon: "į",
			Iopf: "𝕀",
			iopf: "𝕚",
			Iota: "Ι",
			iota: "ι",
			iprod: "⨼",
			iquest: "¿",
			Iscr: "ℐ",
			iscr: "𝒾",
			isin: "∈",
			isindot: "⋵",
			isinE: "⋹",
			isins: "⋴",
			isinsv: "⋳",
			isinv: "∈",
			it: "⁢",
			Itilde: "Ĩ",
			itilde: "ĩ",
			Iukcy: "І",
			iukcy: "і",
			Iuml: "Ï",
			iuml: "ï",
			Jcirc: "Ĵ",
			jcirc: "ĵ",
			Jcy: "Й",
			jcy: "й",
			Jfr: "𝔍",
			jfr: "𝔧",
			jmath: "ȷ",
			Jopf: "𝕁",
			jopf: "𝕛",
			Jscr: "𝒥",
			jscr: "𝒿",
			Jsercy: "Ј",
			jsercy: "ј",
			Jukcy: "Є",
			jukcy: "є",
			Kappa: "Κ",
			kappa: "κ",
			kappav: "ϰ",
			Kcedil: "Ķ",
			kcedil: "ķ",
			Kcy: "К",
			kcy: "к",
			Kfr: "𝔎",
			kfr: "𝔨",
			kgreen: "ĸ",
			KHcy: "Х",
			khcy: "х",
			KJcy: "Ќ",
			kjcy: "ќ",
			Kopf: "𝕂",
			kopf: "𝕜",
			Kscr: "𝒦",
			kscr: "𝓀",
			lAarr: "⇚",
			Lacute: "Ĺ",
			lacute: "ĺ",
			laemptyv: "⦴",
			lagran: "ℒ",
			Lambda: "Λ",
			lambda: "λ",
			Lang: "⟪",
			lang: "⟨",
			langd: "⦑",
			langle: "⟨",
			lap: "⪅",
			Laplacetrf: "ℒ",
			laquo: "«",
			Larr: "↞",
			lArr: "⇐",
			larr: "←",
			larrb: "⇤",
			larrbfs: "⤟",
			larrfs: "⤝",
			larrhk: "↩",
			larrlp: "↫",
			larrpl: "⤹",
			larrsim: "⥳",
			larrtl: "↢",
			lat: "⪫",
			lAtail: "⤛",
			latail: "⤙",
			late: "⪭",
			lates: "⪭︀",
			lBarr: "⤎",
			lbarr: "⤌",
			lbbrk: "❲",
			lbrace: "{",
			lbrack: "[",
			lbrke: "⦋",
			lbrksld: "⦏",
			lbrkslu: "⦍",
			Lcaron: "Ľ",
			lcaron: "ľ",
			Lcedil: "Ļ",
			lcedil: "ļ",
			lceil: "⌈",
			lcub: "{",
			Lcy: "Л",
			lcy: "л",
			ldca: "⤶",
			ldquo: "“",
			ldquor: "„",
			ldrdhar: "⥧",
			ldrushar: "⥋",
			ldsh: "↲",
			lE: "≦",
			le: "≤",
			LeftAngleBracket: "⟨",
			LeftArrow: "←",
			Leftarrow: "⇐",
			leftarrow: "←",
			LeftArrowBar: "⇤",
			LeftArrowRightArrow: "⇆",
			leftarrowtail: "↢",
			LeftCeiling: "⌈",
			LeftDoubleBracket: "⟦",
			LeftDownTeeVector: "⥡",
			LeftDownVector: "⇃",
			LeftDownVectorBar: "⥙",
			LeftFloor: "⌊",
			leftharpoondown: "↽",
			leftharpoonup: "↼",
			leftleftarrows: "⇇",
			LeftRightArrow: "↔",
			Leftrightarrow: "⇔",
			leftrightarrow: "↔",
			leftrightarrows: "⇆",
			leftrightharpoons: "⇋",
			leftrightsquigarrow: "↭",
			LeftRightVector: "⥎",
			LeftTee: "⊣",
			LeftTeeArrow: "↤",
			LeftTeeVector: "⥚",
			leftthreetimes: "⋋",
			LeftTriangle: "⊲",
			LeftTriangleBar: "⧏",
			LeftTriangleEqual: "⊴",
			LeftUpDownVector: "⥑",
			LeftUpTeeVector: "⥠",
			LeftUpVector: "↿",
			LeftUpVectorBar: "⥘",
			LeftVector: "↼",
			LeftVectorBar: "⥒",
			lEg: "⪋",
			leg: "⋚",
			leq: "≤",
			leqq: "≦",
			leqslant: "⩽",
			les: "⩽",
			lescc: "⪨",
			lesdot: "⩿",
			lesdoto: "⪁",
			lesdotor: "⪃",
			lesg: "⋚︀",
			lesges: "⪓",
			lessapprox: "⪅",
			lessdot: "⋖",
			lesseqgtr: "⋚",
			lesseqqgtr: "⪋",
			LessEqualGreater: "⋚",
			LessFullEqual: "≦",
			LessGreater: "≶",
			lessgtr: "≶",
			LessLess: "⪡",
			lesssim: "≲",
			LessSlantEqual: "⩽",
			LessTilde: "≲",
			lfisht: "⥼",
			lfloor: "⌊",
			Lfr: "𝔏",
			lfr: "𝔩",
			lg: "≶",
			lgE: "⪑",
			lHar: "⥢",
			lhard: "↽",
			lharu: "↼",
			lharul: "⥪",
			lhblk: "▄",
			LJcy: "Љ",
			ljcy: "љ",
			Ll: "⋘",
			ll: "≪",
			llarr: "⇇",
			llcorner: "⌞",
			Lleftarrow: "⇚",
			llhard: "⥫",
			lltri: "◺",
			Lmidot: "Ŀ",
			lmidot: "ŀ",
			lmoust: "⎰",
			lmoustache: "⎰",
			lnap: "⪉",
			lnapprox: "⪉",
			lnE: "≨",
			lne: "⪇",
			lneq: "⪇",
			lneqq: "≨",
			lnsim: "⋦",
			loang: "⟬",
			loarr: "⇽",
			lobrk: "⟦",
			LongLeftArrow: "⟵",
			Longleftarrow: "⟸",
			longleftarrow: "⟵",
			LongLeftRightArrow: "⟷",
			Longleftrightarrow: "⟺",
			longleftrightarrow: "⟷",
			longmapsto: "⟼",
			LongRightArrow: "⟶",
			Longrightarrow: "⟹",
			longrightarrow: "⟶",
			looparrowleft: "↫",
			looparrowright: "↬",
			lopar: "⦅",
			Lopf: "𝕃",
			lopf: "𝕝",
			loplus: "⨭",
			lotimes: "⨴",
			lowast: "∗",
			lowbar: "_",
			LowerLeftArrow: "↙",
			LowerRightArrow: "↘",
			loz: "◊",
			lozenge: "◊",
			lozf: "⧫",
			lpar: "(",
			lparlt: "⦓",
			lrarr: "⇆",
			lrcorner: "⌟",
			lrhar: "⇋",
			lrhard: "⥭",
			lrm: "‎",
			lrtri: "⊿",
			lsaquo: "‹",
			Lscr: "ℒ",
			lscr: "𝓁",
			Lsh: "↰",
			lsh: "↰",
			lsim: "≲",
			lsime: "⪍",
			lsimg: "⪏",
			lsqb: "[",
			lsquo: "‘",
			lsquor: "‚",
			Lstrok: "Ł",
			lstrok: "ł",
			Lt: "≪",
			LT: "<",
			lt: "<",
			ltcc: "⪦",
			ltcir: "⩹",
			ltdot: "⋖",
			lthree: "⋋",
			ltimes: "⋉",
			ltlarr: "⥶",
			ltquest: "⩻",
			ltri: "◃",
			ltrie: "⊴",
			ltrif: "◂",
			ltrPar: "⦖",
			lurdshar: "⥊",
			luruhar: "⥦",
			lvertneqq: "≨︀",
			lvnE: "≨︀",
			macr: "¯",
			male: "♂",
			malt: "✠",
			maltese: "✠",
			Map: "⤅",
			map: "↦",
			mapsto: "↦",
			mapstodown: "↧",
			mapstoleft: "↤",
			mapstoup: "↥",
			marker: "▮",
			mcomma: "⨩",
			Mcy: "М",
			mcy: "м",
			mdash: "—",
			mDDot: "∺",
			measuredangle: "∡",
			MediumSpace: " ",
			Mellintrf: "ℳ",
			Mfr: "𝔐",
			mfr: "𝔪",
			mho: "℧",
			micro: "µ",
			mid: "∣",
			midast: "*",
			midcir: "⫰",
			middot: "·",
			minus: "−",
			minusb: "⊟",
			minusd: "∸",
			minusdu: "⨪",
			MinusPlus: "∓",
			mlcp: "⫛",
			mldr: "…",
			mnplus: "∓",
			models: "⊧",
			Mopf: "𝕄",
			mopf: "𝕞",
			mp: "∓",
			Mscr: "ℳ",
			mscr: "𝓂",
			mstpos: "∾",
			Mu: "Μ",
			mu: "μ",
			multimap: "⊸",
			mumap: "⊸",
			nabla: "∇",
			Nacute: "Ń",
			nacute: "ń",
			nang: "∠⃒",
			nap: "≉",
			napE: "⩰̸",
			napid: "≋̸",
			napos: "ŉ",
			napprox: "≉",
			natur: "♮",
			natural: "♮",
			naturals: "ℕ",
			nbsp: "\xA0",
			nbump: "≎̸",
			nbumpe: "≏̸",
			ncap: "⩃",
			Ncaron: "Ň",
			ncaron: "ň",
			Ncedil: "Ņ",
			ncedil: "ņ",
			ncong: "≇",
			ncongdot: "⩭̸",
			ncup: "⩂",
			Ncy: "Н",
			ncy: "н",
			ndash: "–",
			ne: "≠",
			nearhk: "⤤",
			neArr: "⇗",
			nearr: "↗",
			nearrow: "↗",
			nedot: "≐̸",
			NegativeMediumSpace: "​",
			NegativeThickSpace: "​",
			NegativeThinSpace: "​",
			NegativeVeryThinSpace: "​",
			nequiv: "≢",
			nesear: "⤨",
			nesim: "≂̸",
			NestedGreaterGreater: "≫",
			NestedLessLess: "≪",
			NewLine: "\n",
			nexist: "∄",
			nexists: "∄",
			Nfr: "𝔑",
			nfr: "𝔫",
			ngE: "≧̸",
			nge: "≱",
			ngeq: "≱",
			ngeqq: "≧̸",
			ngeqslant: "⩾̸",
			nges: "⩾̸",
			nGg: "⋙̸",
			ngsim: "≵",
			nGt: "≫⃒",
			ngt: "≯",
			ngtr: "≯",
			nGtv: "≫̸",
			nhArr: "⇎",
			nharr: "↮",
			nhpar: "⫲",
			ni: "∋",
			nis: "⋼",
			nisd: "⋺",
			niv: "∋",
			NJcy: "Њ",
			njcy: "њ",
			nlArr: "⇍",
			nlarr: "↚",
			nldr: "‥",
			nlE: "≦̸",
			nle: "≰",
			nLeftarrow: "⇍",
			nleftarrow: "↚",
			nLeftrightarrow: "⇎",
			nleftrightarrow: "↮",
			nleq: "≰",
			nleqq: "≦̸",
			nleqslant: "⩽̸",
			nles: "⩽̸",
			nless: "≮",
			nLl: "⋘̸",
			nlsim: "≴",
			nLt: "≪⃒",
			nlt: "≮",
			nltri: "⋪",
			nltrie: "⋬",
			nLtv: "≪̸",
			nmid: "∤",
			NoBreak: "⁠",
			NonBreakingSpace: "\xA0",
			Nopf: "ℕ",
			nopf: "𝕟",
			Not: "⫬",
			not: "¬",
			NotCongruent: "≢",
			NotCupCap: "≭",
			NotDoubleVerticalBar: "∦",
			NotElement: "∉",
			NotEqual: "≠",
			NotEqualTilde: "≂̸",
			NotExists: "∄",
			NotGreater: "≯",
			NotGreaterEqual: "≱",
			NotGreaterFullEqual: "≧̸",
			NotGreaterGreater: "≫̸",
			NotGreaterLess: "≹",
			NotGreaterSlantEqual: "⩾̸",
			NotGreaterTilde: "≵",
			NotHumpDownHump: "≎̸",
			NotHumpEqual: "≏̸",
			notin: "∉",
			notindot: "⋵̸",
			notinE: "⋹̸",
			notinva: "∉",
			notinvb: "⋷",
			notinvc: "⋶",
			NotLeftTriangle: "⋪",
			NotLeftTriangleBar: "⧏̸",
			NotLeftTriangleEqual: "⋬",
			NotLess: "≮",
			NotLessEqual: "≰",
			NotLessGreater: "≸",
			NotLessLess: "≪̸",
			NotLessSlantEqual: "⩽̸",
			NotLessTilde: "≴",
			NotNestedGreaterGreater: "⪢̸",
			NotNestedLessLess: "⪡̸",
			notni: "∌",
			notniva: "∌",
			notnivb: "⋾",
			notnivc: "⋽",
			NotPrecedes: "⊀",
			NotPrecedesEqual: "⪯̸",
			NotPrecedesSlantEqual: "⋠",
			NotReverseElement: "∌",
			NotRightTriangle: "⋫",
			NotRightTriangleBar: "⧐̸",
			NotRightTriangleEqual: "⋭",
			NotSquareSubset: "⊏̸",
			NotSquareSubsetEqual: "⋢",
			NotSquareSuperset: "⊐̸",
			NotSquareSupersetEqual: "⋣",
			NotSubset: "⊂⃒",
			NotSubsetEqual: "⊈",
			NotSucceeds: "⊁",
			NotSucceedsEqual: "⪰̸",
			NotSucceedsSlantEqual: "⋡",
			NotSucceedsTilde: "≿̸",
			NotSuperset: "⊃⃒",
			NotSupersetEqual: "⊉",
			NotTilde: "≁",
			NotTildeEqual: "≄",
			NotTildeFullEqual: "≇",
			NotTildeTilde: "≉",
			NotVerticalBar: "∤",
			npar: "∦",
			nparallel: "∦",
			nparsl: "⫽⃥",
			npart: "∂̸",
			npolint: "⨔",
			npr: "⊀",
			nprcue: "⋠",
			npre: "⪯̸",
			nprec: "⊀",
			npreceq: "⪯̸",
			nrArr: "⇏",
			nrarr: "↛",
			nrarrc: "⤳̸",
			nrarrw: "↝̸",
			nRightarrow: "⇏",
			nrightarrow: "↛",
			nrtri: "⋫",
			nrtrie: "⋭",
			nsc: "⊁",
			nsccue: "⋡",
			nsce: "⪰̸",
			Nscr: "𝒩",
			nscr: "𝓃",
			nshortmid: "∤",
			nshortparallel: "∦",
			nsim: "≁",
			nsime: "≄",
			nsimeq: "≄",
			nsmid: "∤",
			nspar: "∦",
			nsqsube: "⋢",
			nsqsupe: "⋣",
			nsub: "⊄",
			nsubE: "⫅̸",
			nsube: "⊈",
			nsubset: "⊂⃒",
			nsubseteq: "⊈",
			nsubseteqq: "⫅̸",
			nsucc: "⊁",
			nsucceq: "⪰̸",
			nsup: "⊅",
			nsupE: "⫆̸",
			nsupe: "⊉",
			nsupset: "⊃⃒",
			nsupseteq: "⊉",
			nsupseteqq: "⫆̸",
			ntgl: "≹",
			Ntilde: "Ñ",
			ntilde: "ñ",
			ntlg: "≸",
			ntriangleleft: "⋪",
			ntrianglelefteq: "⋬",
			ntriangleright: "⋫",
			ntrianglerighteq: "⋭",
			Nu: "Ν",
			nu: "ν",
			num: "#",
			numero: "№",
			numsp: " ",
			nvap: "≍⃒",
			nVDash: "⊯",
			nVdash: "⊮",
			nvDash: "⊭",
			nvdash: "⊬",
			nvge: "≥⃒",
			nvgt: ">⃒",
			nvHarr: "⤄",
			nvinfin: "⧞",
			nvlArr: "⤂",
			nvle: "≤⃒",
			nvlt: "<⃒",
			nvltrie: "⊴⃒",
			nvrArr: "⤃",
			nvrtrie: "⊵⃒",
			nvsim: "∼⃒",
			nwarhk: "⤣",
			nwArr: "⇖",
			nwarr: "↖",
			nwarrow: "↖",
			nwnear: "⤧",
			Oacute: "Ó",
			oacute: "ó",
			oast: "⊛",
			ocir: "⊚",
			Ocirc: "Ô",
			ocirc: "ô",
			Ocy: "О",
			ocy: "о",
			odash: "⊝",
			Odblac: "Ő",
			odblac: "ő",
			odiv: "⨸",
			odot: "⊙",
			odsold: "⦼",
			OElig: "Œ",
			oelig: "œ",
			ofcir: "⦿",
			Ofr: "𝔒",
			ofr: "𝔬",
			ogon: "˛",
			Ograve: "Ò",
			ograve: "ò",
			ogt: "⧁",
			ohbar: "⦵",
			ohm: "Ω",
			oint: "∮",
			olarr: "↺",
			olcir: "⦾",
			olcross: "⦻",
			oline: "‾",
			olt: "⧀",
			Omacr: "Ō",
			omacr: "ō",
			Omega: "Ω",
			omega: "ω",
			Omicron: "Ο",
			omicron: "ο",
			omid: "⦶",
			ominus: "⊖",
			Oopf: "𝕆",
			oopf: "𝕠",
			opar: "⦷",
			OpenCurlyDoubleQuote: "“",
			OpenCurlyQuote: "‘",
			operp: "⦹",
			oplus: "⊕",
			Or: "⩔",
			or: "∨",
			orarr: "↻",
			ord: "⩝",
			order: "ℴ",
			orderof: "ℴ",
			ordf: "ª",
			ordm: "º",
			origof: "⊶",
			oror: "⩖",
			orslope: "⩗",
			orv: "⩛",
			oS: "Ⓢ",
			Oscr: "𝒪",
			oscr: "ℴ",
			Oslash: "Ø",
			oslash: "ø",
			osol: "⊘",
			Otilde: "Õ",
			otilde: "õ",
			Otimes: "⨷",
			otimes: "⊗",
			otimesas: "⨶",
			Ouml: "Ö",
			ouml: "ö",
			ovbar: "⌽",
			OverBar: "‾",
			OverBrace: "⏞",
			OverBracket: "⎴",
			OverParenthesis: "⏜",
			par: "∥",
			para: "¶",
			parallel: "∥",
			parsim: "⫳",
			parsl: "⫽",
			part: "∂",
			PartialD: "∂",
			Pcy: "П",
			pcy: "п",
			percnt: "%",
			period: ".",
			permil: "‰",
			perp: "⊥",
			pertenk: "‱",
			Pfr: "𝔓",
			pfr: "𝔭",
			Phi: "Φ",
			phi: "φ",
			phiv: "ϕ",
			phmmat: "ℳ",
			phone: "☎",
			Pi: "Π",
			pi: "π",
			pitchfork: "⋔",
			piv: "ϖ",
			planck: "ℏ",
			planckh: "ℎ",
			plankv: "ℏ",
			plus: "+",
			plusacir: "⨣",
			plusb: "⊞",
			pluscir: "⨢",
			plusdo: "∔",
			plusdu: "⨥",
			pluse: "⩲",
			PlusMinus: "±",
			plusmn: "±",
			plussim: "⨦",
			plustwo: "⨧",
			pm: "±",
			Poincareplane: "ℌ",
			pointint: "⨕",
			Popf: "ℙ",
			popf: "𝕡",
			pound: "£",
			Pr: "⪻",
			pr: "≺",
			prap: "⪷",
			prcue: "≼",
			prE: "⪳",
			pre: "⪯",
			prec: "≺",
			precapprox: "⪷",
			preccurlyeq: "≼",
			Precedes: "≺",
			PrecedesEqual: "⪯",
			PrecedesSlantEqual: "≼",
			PrecedesTilde: "≾",
			preceq: "⪯",
			precnapprox: "⪹",
			precneqq: "⪵",
			precnsim: "⋨",
			precsim: "≾",
			Prime: "″",
			prime: "′",
			primes: "ℙ",
			prnap: "⪹",
			prnE: "⪵",
			prnsim: "⋨",
			prod: "∏",
			Product: "∏",
			profalar: "⌮",
			profline: "⌒",
			profsurf: "⌓",
			prop: "∝",
			Proportion: "∷",
			Proportional: "∝",
			propto: "∝",
			prsim: "≾",
			prurel: "⊰",
			Pscr: "𝒫",
			pscr: "𝓅",
			Psi: "Ψ",
			psi: "ψ",
			puncsp: " ",
			Qfr: "𝔔",
			qfr: "𝔮",
			qint: "⨌",
			Qopf: "ℚ",
			qopf: "𝕢",
			qprime: "⁗",
			Qscr: "𝒬",
			qscr: "𝓆",
			quaternions: "ℍ",
			quatint: "⨖",
			quest: "?",
			questeq: "≟",
			QUOT: "\"",
			quot: "\"",
			rAarr: "⇛",
			race: "∽̱",
			Racute: "Ŕ",
			racute: "ŕ",
			radic: "√",
			raemptyv: "⦳",
			Rang: "⟫",
			rang: "⟩",
			rangd: "⦒",
			range: "⦥",
			rangle: "⟩",
			raquo: "»",
			Rarr: "↠",
			rArr: "⇒",
			rarr: "→",
			rarrap: "⥵",
			rarrb: "⇥",
			rarrbfs: "⤠",
			rarrc: "⤳",
			rarrfs: "⤞",
			rarrhk: "↪",
			rarrlp: "↬",
			rarrpl: "⥅",
			rarrsim: "⥴",
			Rarrtl: "⤖",
			rarrtl: "↣",
			rarrw: "↝",
			rAtail: "⤜",
			ratail: "⤚",
			ratio: "∶",
			rationals: "ℚ",
			RBarr: "⤐",
			rBarr: "⤏",
			rbarr: "⤍",
			rbbrk: "❳",
			rbrace: "}",
			rbrack: "]",
			rbrke: "⦌",
			rbrksld: "⦎",
			rbrkslu: "⦐",
			Rcaron: "Ř",
			rcaron: "ř",
			Rcedil: "Ŗ",
			rcedil: "ŗ",
			rceil: "⌉",
			rcub: "}",
			Rcy: "Р",
			rcy: "р",
			rdca: "⤷",
			rdldhar: "⥩",
			rdquo: "”",
			rdquor: "”",
			rdsh: "↳",
			Re: "ℜ",
			real: "ℜ",
			realine: "ℛ",
			realpart: "ℜ",
			reals: "ℝ",
			rect: "▭",
			REG: "®",
			reg: "®",
			ReverseElement: "∋",
			ReverseEquilibrium: "⇋",
			ReverseUpEquilibrium: "⥯",
			rfisht: "⥽",
			rfloor: "⌋",
			Rfr: "ℜ",
			rfr: "𝔯",
			rHar: "⥤",
			rhard: "⇁",
			rharu: "⇀",
			rharul: "⥬",
			Rho: "Ρ",
			rho: "ρ",
			rhov: "ϱ",
			RightAngleBracket: "⟩",
			RightArrow: "→",
			Rightarrow: "⇒",
			rightarrow: "→",
			RightArrowBar: "⇥",
			RightArrowLeftArrow: "⇄",
			rightarrowtail: "↣",
			RightCeiling: "⌉",
			RightDoubleBracket: "⟧",
			RightDownTeeVector: "⥝",
			RightDownVector: "⇂",
			RightDownVectorBar: "⥕",
			RightFloor: "⌋",
			rightharpoondown: "⇁",
			rightharpoonup: "⇀",
			rightleftarrows: "⇄",
			rightleftharpoons: "⇌",
			rightrightarrows: "⇉",
			rightsquigarrow: "↝",
			RightTee: "⊢",
			RightTeeArrow: "↦",
			RightTeeVector: "⥛",
			rightthreetimes: "⋌",
			RightTriangle: "⊳",
			RightTriangleBar: "⧐",
			RightTriangleEqual: "⊵",
			RightUpDownVector: "⥏",
			RightUpTeeVector: "⥜",
			RightUpVector: "↾",
			RightUpVectorBar: "⥔",
			RightVector: "⇀",
			RightVectorBar: "⥓",
			ring: "˚",
			risingdotseq: "≓",
			rlarr: "⇄",
			rlhar: "⇌",
			rlm: "‏",
			rmoust: "⎱",
			rmoustache: "⎱",
			rnmid: "⫮",
			roang: "⟭",
			roarr: "⇾",
			robrk: "⟧",
			ropar: "⦆",
			Ropf: "ℝ",
			ropf: "𝕣",
			roplus: "⨮",
			rotimes: "⨵",
			RoundImplies: "⥰",
			rpar: ")",
			rpargt: "⦔",
			rppolint: "⨒",
			rrarr: "⇉",
			Rrightarrow: "⇛",
			rsaquo: "›",
			Rscr: "ℛ",
			rscr: "𝓇",
			Rsh: "↱",
			rsh: "↱",
			rsqb: "]",
			rsquo: "’",
			rsquor: "’",
			rthree: "⋌",
			rtimes: "⋊",
			rtri: "▹",
			rtrie: "⊵",
			rtrif: "▸",
			rtriltri: "⧎",
			RuleDelayed: "⧴",
			ruluhar: "⥨",
			rx: "℞",
			Sacute: "Ś",
			sacute: "ś",
			sbquo: "‚",
			Sc: "⪼",
			sc: "≻",
			scap: "⪸",
			Scaron: "Š",
			scaron: "š",
			sccue: "≽",
			scE: "⪴",
			sce: "⪰",
			Scedil: "Ş",
			scedil: "ş",
			Scirc: "Ŝ",
			scirc: "ŝ",
			scnap: "⪺",
			scnE: "⪶",
			scnsim: "⋩",
			scpolint: "⨓",
			scsim: "≿",
			Scy: "С",
			scy: "с",
			sdot: "⋅",
			sdotb: "⊡",
			sdote: "⩦",
			searhk: "⤥",
			seArr: "⇘",
			searr: "↘",
			searrow: "↘",
			sect: "§",
			semi: ";",
			seswar: "⤩",
			setminus: "∖",
			setmn: "∖",
			sext: "✶",
			Sfr: "𝔖",
			sfr: "𝔰",
			sfrown: "⌢",
			sharp: "♯",
			SHCHcy: "Щ",
			shchcy: "щ",
			SHcy: "Ш",
			shcy: "ш",
			ShortDownArrow: "↓",
			ShortLeftArrow: "←",
			shortmid: "∣",
			shortparallel: "∥",
			ShortRightArrow: "→",
			ShortUpArrow: "↑",
			shy: "­",
			Sigma: "Σ",
			sigma: "σ",
			sigmaf: "ς",
			sigmav: "ς",
			sim: "∼",
			simdot: "⩪",
			sime: "≃",
			simeq: "≃",
			simg: "⪞",
			simgE: "⪠",
			siml: "⪝",
			simlE: "⪟",
			simne: "≆",
			simplus: "⨤",
			simrarr: "⥲",
			slarr: "←",
			SmallCircle: "∘",
			smallsetminus: "∖",
			smashp: "⨳",
			smeparsl: "⧤",
			smid: "∣",
			smile: "⌣",
			smt: "⪪",
			smte: "⪬",
			smtes: "⪬︀",
			SOFTcy: "Ь",
			softcy: "ь",
			sol: "/",
			solb: "⧄",
			solbar: "⌿",
			Sopf: "𝕊",
			sopf: "𝕤",
			spades: "♠",
			spadesuit: "♠",
			spar: "∥",
			sqcap: "⊓",
			sqcaps: "⊓︀",
			sqcup: "⊔",
			sqcups: "⊔︀",
			Sqrt: "√",
			sqsub: "⊏",
			sqsube: "⊑",
			sqsubset: "⊏",
			sqsubseteq: "⊑",
			sqsup: "⊐",
			sqsupe: "⊒",
			sqsupset: "⊐",
			sqsupseteq: "⊒",
			squ: "□",
			Square: "□",
			square: "□",
			SquareIntersection: "⊓",
			SquareSubset: "⊏",
			SquareSubsetEqual: "⊑",
			SquareSuperset: "⊐",
			SquareSupersetEqual: "⊒",
			SquareUnion: "⊔",
			squarf: "▪",
			squf: "▪",
			srarr: "→",
			Sscr: "𝒮",
			sscr: "𝓈",
			ssetmn: "∖",
			ssmile: "⌣",
			sstarf: "⋆",
			Star: "⋆",
			star: "☆",
			starf: "★",
			straightepsilon: "ϵ",
			straightphi: "ϕ",
			strns: "¯",
			Sub: "⋐",
			sub: "⊂",
			subdot: "⪽",
			subE: "⫅",
			sube: "⊆",
			subedot: "⫃",
			submult: "⫁",
			subnE: "⫋",
			subne: "⊊",
			subplus: "⪿",
			subrarr: "⥹",
			Subset: "⋐",
			subset: "⊂",
			subseteq: "⊆",
			subseteqq: "⫅",
			SubsetEqual: "⊆",
			subsetneq: "⊊",
			subsetneqq: "⫋",
			subsim: "⫇",
			subsub: "⫕",
			subsup: "⫓",
			succ: "≻",
			succapprox: "⪸",
			succcurlyeq: "≽",
			Succeeds: "≻",
			SucceedsEqual: "⪰",
			SucceedsSlantEqual: "≽",
			SucceedsTilde: "≿",
			succeq: "⪰",
			succnapprox: "⪺",
			succneqq: "⪶",
			succnsim: "⋩",
			succsim: "≿",
			SuchThat: "∋",
			Sum: "∑",
			sum: "∑",
			sung: "♪",
			Sup: "⋑",
			sup: "⊃",
			sup1: "¹",
			sup2: "²",
			sup3: "³",
			supdot: "⪾",
			supdsub: "⫘",
			supE: "⫆",
			supe: "⊇",
			supedot: "⫄",
			Superset: "⊃",
			SupersetEqual: "⊇",
			suphsol: "⟉",
			suphsub: "⫗",
			suplarr: "⥻",
			supmult: "⫂",
			supnE: "⫌",
			supne: "⊋",
			supplus: "⫀",
			Supset: "⋑",
			supset: "⊃",
			supseteq: "⊇",
			supseteqq: "⫆",
			supsetneq: "⊋",
			supsetneqq: "⫌",
			supsim: "⫈",
			supsub: "⫔",
			supsup: "⫖",
			swarhk: "⤦",
			swArr: "⇙",
			swarr: "↙",
			swarrow: "↙",
			swnwar: "⤪",
			szlig: "ß",
			Tab: "	",
			target: "⌖",
			Tau: "Τ",
			tau: "τ",
			tbrk: "⎴",
			Tcaron: "Ť",
			tcaron: "ť",
			Tcedil: "Ţ",
			tcedil: "ţ",
			Tcy: "Т",
			tcy: "т",
			tdot: "⃛",
			telrec: "⌕",
			Tfr: "𝔗",
			tfr: "𝔱",
			there4: "∴",
			Therefore: "∴",
			therefore: "∴",
			Theta: "Θ",
			theta: "θ",
			thetasym: "ϑ",
			thetav: "ϑ",
			thickapprox: "≈",
			thicksim: "∼",
			ThickSpace: "  ",
			thinsp: " ",
			ThinSpace: " ",
			thkap: "≈",
			thksim: "∼",
			THORN: "Þ",
			thorn: "þ",
			Tilde: "∼",
			tilde: "˜",
			TildeEqual: "≃",
			TildeFullEqual: "≅",
			TildeTilde: "≈",
			times: "×",
			timesb: "⊠",
			timesbar: "⨱",
			timesd: "⨰",
			tint: "∭",
			toea: "⤨",
			top: "⊤",
			topbot: "⌶",
			topcir: "⫱",
			Topf: "𝕋",
			topf: "𝕥",
			topfork: "⫚",
			tosa: "⤩",
			tprime: "‴",
			TRADE: "™",
			trade: "™",
			triangle: "▵",
			triangledown: "▿",
			triangleleft: "◃",
			trianglelefteq: "⊴",
			triangleq: "≜",
			triangleright: "▹",
			trianglerighteq: "⊵",
			tridot: "◬",
			trie: "≜",
			triminus: "⨺",
			TripleDot: "⃛",
			triplus: "⨹",
			trisb: "⧍",
			tritime: "⨻",
			trpezium: "⏢",
			Tscr: "𝒯",
			tscr: "𝓉",
			TScy: "Ц",
			tscy: "ц",
			TSHcy: "Ћ",
			tshcy: "ћ",
			Tstrok: "Ŧ",
			tstrok: "ŧ",
			twixt: "≬",
			twoheadleftarrow: "↞",
			twoheadrightarrow: "↠",
			Uacute: "Ú",
			uacute: "ú",
			Uarr: "↟",
			uArr: "⇑",
			uarr: "↑",
			Uarrocir: "⥉",
			Ubrcy: "Ў",
			ubrcy: "ў",
			Ubreve: "Ŭ",
			ubreve: "ŭ",
			Ucirc: "Û",
			ucirc: "û",
			Ucy: "У",
			ucy: "у",
			udarr: "⇅",
			Udblac: "Ű",
			udblac: "ű",
			udhar: "⥮",
			ufisht: "⥾",
			Ufr: "𝔘",
			ufr: "𝔲",
			Ugrave: "Ù",
			ugrave: "ù",
			uHar: "⥣",
			uharl: "↿",
			uharr: "↾",
			uhblk: "▀",
			ulcorn: "⌜",
			ulcorner: "⌜",
			ulcrop: "⌏",
			ultri: "◸",
			Umacr: "Ū",
			umacr: "ū",
			uml: "¨",
			UnderBar: "_",
			UnderBrace: "⏟",
			UnderBracket: "⎵",
			UnderParenthesis: "⏝",
			Union: "⋃",
			UnionPlus: "⊎",
			Uogon: "Ų",
			uogon: "ų",
			Uopf: "𝕌",
			uopf: "𝕦",
			UpArrow: "↑",
			Uparrow: "⇑",
			uparrow: "↑",
			UpArrowBar: "⤒",
			UpArrowDownArrow: "⇅",
			UpDownArrow: "↕",
			Updownarrow: "⇕",
			updownarrow: "↕",
			UpEquilibrium: "⥮",
			upharpoonleft: "↿",
			upharpoonright: "↾",
			uplus: "⊎",
			UpperLeftArrow: "↖",
			UpperRightArrow: "↗",
			Upsi: "ϒ",
			upsi: "υ",
			upsih: "ϒ",
			Upsilon: "Υ",
			upsilon: "υ",
			UpTee: "⊥",
			UpTeeArrow: "↥",
			upuparrows: "⇈",
			urcorn: "⌝",
			urcorner: "⌝",
			urcrop: "⌎",
			Uring: "Ů",
			uring: "ů",
			urtri: "◹",
			Uscr: "𝒰",
			uscr: "𝓊",
			utdot: "⋰",
			Utilde: "Ũ",
			utilde: "ũ",
			utri: "▵",
			utrif: "▴",
			uuarr: "⇈",
			Uuml: "Ü",
			uuml: "ü",
			uwangle: "⦧",
			vangrt: "⦜",
			varepsilon: "ϵ",
			varkappa: "ϰ",
			varnothing: "∅",
			varphi: "ϕ",
			varpi: "ϖ",
			varpropto: "∝",
			vArr: "⇕",
			varr: "↕",
			varrho: "ϱ",
			varsigma: "ς",
			varsubsetneq: "⊊︀",
			varsubsetneqq: "⫋︀",
			varsupsetneq: "⊋︀",
			varsupsetneqq: "⫌︀",
			vartheta: "ϑ",
			vartriangleleft: "⊲",
			vartriangleright: "⊳",
			Vbar: "⫫",
			vBar: "⫨",
			vBarv: "⫩",
			Vcy: "В",
			vcy: "в",
			VDash: "⊫",
			Vdash: "⊩",
			vDash: "⊨",
			vdash: "⊢",
			Vdashl: "⫦",
			Vee: "⋁",
			vee: "∨",
			veebar: "⊻",
			veeeq: "≚",
			vellip: "⋮",
			Verbar: "‖",
			verbar: "|",
			Vert: "‖",
			vert: "|",
			VerticalBar: "∣",
			VerticalLine: "|",
			VerticalSeparator: "❘",
			VerticalTilde: "≀",
			VeryThinSpace: " ",
			Vfr: "𝔙",
			vfr: "𝔳",
			vltri: "⊲",
			vnsub: "⊂⃒",
			vnsup: "⊃⃒",
			Vopf: "𝕍",
			vopf: "𝕧",
			vprop: "∝",
			vrtri: "⊳",
			Vscr: "𝒱",
			vscr: "𝓋",
			vsubnE: "⫋︀",
			vsubne: "⊊︀",
			vsupnE: "⫌︀",
			vsupne: "⊋︀",
			Vvdash: "⊪",
			vzigzag: "⦚",
			Wcirc: "Ŵ",
			wcirc: "ŵ",
			wedbar: "⩟",
			Wedge: "⋀",
			wedge: "∧",
			wedgeq: "≙",
			weierp: "℘",
			Wfr: "𝔚",
			wfr: "𝔴",
			Wopf: "𝕎",
			wopf: "𝕨",
			wp: "℘",
			wr: "≀",
			wreath: "≀",
			Wscr: "𝒲",
			wscr: "𝓌",
			xcap: "⋂",
			xcirc: "◯",
			xcup: "⋃",
			xdtri: "▽",
			Xfr: "𝔛",
			xfr: "𝔵",
			xhArr: "⟺",
			xharr: "⟷",
			Xi: "Ξ",
			xi: "ξ",
			xlArr: "⟸",
			xlarr: "⟵",
			xmap: "⟼",
			xnis: "⋻",
			xodot: "⨀",
			Xopf: "𝕏",
			xopf: "𝕩",
			xoplus: "⨁",
			xotime: "⨂",
			xrArr: "⟹",
			xrarr: "⟶",
			Xscr: "𝒳",
			xscr: "𝓍",
			xsqcup: "⨆",
			xuplus: "⨄",
			xutri: "△",
			xvee: "⋁",
			xwedge: "⋀",
			Yacute: "Ý",
			yacute: "ý",
			YAcy: "Я",
			yacy: "я",
			Ycirc: "Ŷ",
			ycirc: "ŷ",
			Ycy: "Ы",
			ycy: "ы",
			yen: "¥",
			Yfr: "𝔜",
			yfr: "𝔶",
			YIcy: "Ї",
			yicy: "ї",
			Yopf: "𝕐",
			yopf: "𝕪",
			Yscr: "𝒴",
			yscr: "𝓎",
			YUcy: "Ю",
			yucy: "ю",
			Yuml: "Ÿ",
			yuml: "ÿ",
			Zacute: "Ź",
			zacute: "ź",
			Zcaron: "Ž",
			zcaron: "ž",
			Zcy: "З",
			zcy: "з",
			Zdot: "Ż",
			zdot: "ż",
			zeetrf: "ℨ",
			ZeroWidthSpace: "​",
			Zeta: "Ζ",
			zeta: "ζ",
			Zfr: "ℨ",
			zfr: "𝔷",
			ZHcy: "Ж",
			zhcy: "ж",
			zigrarr: "⇝",
			Zopf: "ℤ",
			zopf: "𝕫",
			Zscr: "𝒵",
			zscr: "𝓏",
			zwj: "‍",
			zwnj: "‌"
		}), e.entityMap = e.HTML_ENTITIES;
	}), h = a((e) => {
		var t = c(), n = d(), r = u(), o = t.isHTMLEscapableRawTextElement, i = t.isHTMLMimeType, a = t.isHTMLRawTextElement, s = t.hasOwn, l = t.NAMESPACE, p = r.ParseError, f = r.DOMException;
		function h() {}
		h.prototype = { parse: function(e, r, o) {
			var a = this.domBuilder;
			a.startDocument(), function(e, t) {
				for (var n in e) s(e, n) && (t[n] = e[n]);
			}(r, r = Object.create(null)), function(e, r, o, a, l) {
				var c = i(a.mimeType);
				e.indexOf(n.UNICODE_REPLACEMENT_CHARACTER) >= 0 && l.warning("Unicode replacement character detected, source encoding issues?");
				function u(e) {
					if (e > 65535) {
						var t = 55296 + ((e -= 65536) >> 10), n = 56320 + (1023 & e);
						return String.fromCharCode(t, n);
					}
					return String.fromCharCode(e);
				}
				function d(e) {
					var t = ";" === e[e.length - 1] ? e : e + ";";
					if (!c && t !== e) return l.error("EntityRef: expecting ;"), e;
					var r = n.Reference.exec(t);
					if (!r || r[0].length !== t.length) return l.error("entity not matching Reference production: " + e), e;
					var i = t.slice(1, -1);
					return s(o, i) ? o[i] : "#" === i.charAt(0) ? u(parseInt(i.substring(1).replace("x", "0x"))) : (l.error("entity not found:" + e), e);
				}
				function h(t) {
					if (t > A) {
						var n = e.substring(A, t).replace(m, d);
						I && T(A), a.characters(n, 0, t - A), A = t;
					}
				}
				var y = 0, N = 0, E = /\r\n?|\n|$/g, I = a.locator;
				function T(t, n) {
					for (; t >= N && (n = E.exec(e));) y = N, N = n.index + n[0].length, I.lineNumber++;
					I.columnNumber = t - y + 1;
				}
				var C = [{ currentNSMap: r }], $ = [], A = 0;
				for (;;) {
					try {
						var _ = e.indexOf("<", A);
						if (_ < 0) {
							if (!c && $.length > 0) return l.fatalError("unclosed xml tag(s): " + $.join(", "));
							if (!e.substring(A).match(/^\s*$/)) {
								var P = a.doc, R = P.createTextNode(e.substring(A));
								if (P.documentElement) return l.error("Extra content at the end of the document");
								P.appendChild(R), a.currentElement = R;
							}
							return;
						}
						if (_ > A) {
							var M = e.substring(A, _);
							c || 0 !== $.length || (M = M.replace(new RegExp(n.S_OPT.source, "g"), "")) && l.error("Unexpected content outside root element: '" + M + "'"), h(_);
						}
						switch (e.charAt(_ + 1)) {
							case "/":
								var D = e.indexOf(">", _ + 2), L = e.substring(_ + 2, D > 0 ? D : void 0);
								if (!L) return l.fatalError("end tag name missing");
								var O = n.reg("^", n.QName_group, n.S_OPT, "$"), F = D > 0 && O.exec(L);
								if (!F) {
									var B = D > 0 && n.reg("^", n.QName_group).exec(L);
									if (c && B) l.warning("end tag name contains invalid trailing characters: \"" + L + "\""), F = B;
									else {
										if (!B || !new RegExp(O.source, O.flags + "m").test(L)) return l.fatalError("end tag name contains invalid characters: \"" + L + "\"");
										l.error("end tag name is followed by a line break and trailing content: \"" + L + "\""), F = B;
									}
								}
								if (!a.currentElement && !a.doc.documentElement) return;
								var U = $[$.length - 1] || a.currentElement.tagName || a.doc.documentElement.tagName || "";
								if (U !== F[1]) {
									var z = F[1].toLowerCase();
									if (!c || U.toLowerCase() !== z) return l.fatalError("Opening and ending tag mismatch: \"" + U + "\" != \"" + L + "\"");
								}
								var j = C.pop();
								$.pop();
								var H = j.localNSMap;
								if (a.endElement(j.uri, j.localName, U), H) for (var q in H) s(H, q) && a.endPrefixMapping(q);
								D++;
								break;
							case "?":
								I && T(_), D = k(e, _, a, l);
								break;
							case "!":
								I && T(_), D = x(e, _, a, l, c);
								break;
							default:
								I && T(_);
								var W = new S(), X = C[C.length - 1].currentNSMap, V = (D = w(e, _, W, X, d, l, c), W.length);
								if (W.closed || (c && t.isHTMLVoidElement(W.tagName) ? W.closed = !0 : $.push(W.tagName)), I && V) {
									for (var G = g(I, {}), Z = 0; Z < V; Z++) {
										var Y = W[Z];
										T(Y.offset), Y.locator = g(I, {});
									}
									a.locator = G, b(W, a, X) && C.push(W), a.locator = I;
								} else b(W, a, X) && C.push(W);
								c && !W.closed ? D = v(e, D, W.tagName, d, a) : D++;
						}
					} catch (J) {
						if (J instanceof p) throw J;
						if (J instanceof f) return l.fatalError("Error constructing the DOM: " + J.name + ": " + J.message, J);
						l.error("element parse error: " + J), D = -1;
					}
					D > A ? A = D : h(Math.max(_, A) + 1);
				}
			}(e, r, o, a, this.errorHandler), a.endDocument();
		} };
		var m = /&#?\w+;?/g;
		function g(e, t) {
			return t.lineNumber = e.lineNumber, t.columnNumber = e.columnNumber, t;
		}
		function w(e, t, n, r, o, i, a) {
			function l(e, t, r) {
				return s(n.attributeNames, e) ? i.fatalError("Attribute " + e + " redefined") : !a && t.indexOf("<") >= 0 ? i.fatalError("Unescaped '<' not allowed in attributes values") : void n.addValue(e, t.replace(/[\t\n\r]/g, " ").replace(m, o), r);
			}
			for (var c, u = ++t, d = 0;;) {
				var p = e.charAt(u);
				if (0 === d && "<" === p) throw new Error("unexpected < in tag name: " + e.slice(t, u));
				switch (p) {
					case "=":
						if (1 === d) c = e.slice(t, u), d = 3;
						else {
							if (2 !== d) throw new Error("attribute equal must after attrName");
							d = 3;
						}
						break;
					case "'":
					case "\"":
						if (3 === d || 1 === d) {
							if (1 === d && (i.warning("attribute value must after \"=\""), c = e.slice(t, u)), t = u + 1, !((u = e.indexOf(p, t)) > 0)) throw new Error("attribute value no end '" + p + "' match");
							l(c, f = e.slice(t, u), t - 1), d = 5;
						} else {
							if (4 != d) throw new Error("attribute value must after \"=\"");
							l(c, f = e.slice(t, u), t), i.warning("attribute \"" + c + "\" missed start quot(" + p + ")!!"), t = u + 1, d = 5;
						}
						break;
					case "/":
						switch (d) {
							case 0: n.setTagName(e.slice(t, u));
							case 5:
							case 6:
							case 7: d = 7, n.closed = !0;
							case 4:
							case 1: break;
							case 2:
								n.closed = !0;
								break;
							default: throw new Error("attribute invalid close char('/')");
						}
						break;
					case "": return i.error("unexpected end of input"), 0 == d && n.setTagName(e.slice(t, u)), u;
					case ">":
						switch (d) {
							case 0: n.setTagName(e.slice(t, u));
							case 5:
							case 6:
							case 7: break;
							case 4:
							case 1: "/" === (f = e.slice(t, u)).slice(-1) && (n.closed = !0, f = f.slice(0, -1));
							case 2:
								2 === d && (f = c), 4 == d ? (i.warning("attribute \"" + f + "\" missed quot(\")!"), l(c, f, t)) : (a || i.warning("attribute \"" + f + "\" missed value!! \"" + f + "\" instead!!"), l(f, f, t));
								break;
							case 3: if (!a) return i.fatalError("AttValue: ' or \" expected");
						}
						return u;
					case "": p = " ";
					default: if (p <= " ") switch (d) {
						case 0:
							n.setTagName(e.slice(t, u)), d = 6;
							break;
						case 1:
							c = e.slice(t, u), d = 2;
							break;
						case 4:
							var f = e.slice(t, u);
							i.warning("attribute \"" + f + "\" missed quot(\")!!"), l(c, f, t);
						case 5: d = 6;
					}
					else switch (d) {
						case 2:
							a || i.warning("attribute \"" + c + "\" missed value!! \"" + c + "\" instead2!!"), l(c, c, t), t = u, d = 1;
							break;
						case 5: i.warning("attribute space is required\"" + c + "\"!!");
						case 6:
							d = 1, t = u;
							break;
						case 3:
							d = 4, t = u;
							break;
						case 7: throw new Error("elements closed character '/' and '>' must be connected to");
					}
				}
				u++;
			}
		}
		function b(e, t, n) {
			for (var r = e.tagName, o = null, i = e.length; i--;) {
				var a = e[i], c = a.qName, u = a.value;
				if ((h = c.indexOf(":")) > 0) var d = a.prefix = c.slice(0, h), p = c.slice(h + 1), f = "xmlns" === d && p;
				else p = c, d = null, f = "xmlns" === c && "";
				a.localName = p, !1 !== f && (null == o && (o = Object.create(null), n = Object.create(n)), n[f] = o[f] = u, a.uri = l.XMLNS, t.startPrefixMapping(f, u));
			}
			for (i = e.length; i--;) (a = e[i]).prefix && ("xml" === a.prefix && (a.uri = l.XML), "xmlns" !== a.prefix && (a.uri = n[a.prefix]));
			var h;
			(h = r.indexOf(":")) > 0 ? (d = e.prefix = r.slice(0, h), p = e.localName = r.slice(h + 1)) : (d = null, p = e.localName = r);
			var m = e.uri = n[d || ""];
			if (t.startElement(m, p, r, e), !e.closed) return e.currentNSMap = n, e.localNSMap = o, !0;
			if (t.endElement(m, p, r), o) for (d in o) s(o, d) && t.endPrefixMapping(d);
		}
		function v(e, t, n, r, i) {
			var s = o(n);
			if (s || a(n)) {
				var l = new RegExp("</" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ">", "ig");
				l.lastIndex = t;
				var c = l.exec(e), u = c ? c.index : -1;
				if (u < 0) return t + 1;
				var d = e.substring(t + 1, u);
				return s && (d = d.replace(m, r)), i.characters(d, 0, d.length), u;
			}
			return t + 1;
		}
		function y(e, t) {
			var r = t;
			function o(t) {
				return t = t || 0, e.charAt(r + t);
			}
			function i(e) {
				r += e = e || 1;
			}
			function a() {
				return e.substring(r);
			}
			return {
				char: o,
				getIndex: function() {
					return r;
				},
				getMatch: function(e) {
					var t = n.reg("^", e).exec(a());
					return t ? (i(t[0].length), t[0]) : null;
				},
				getSource: function() {
					return e;
				},
				skip: i,
				skipBlanks: function() {
					for (var t = 0; r < e.length;) {
						var n = o();
						if (" " !== n && "\n" !== n && "	" !== n && "\r" !== n) return t;
						t++, i();
					}
					return -1;
				},
				substringFromIndex: a,
				substringStartsWith: function(t) {
					return e.substring(r, r + t.length) === t;
				},
				substringStartsWithCaseInsensitive: function(t) {
					return e.substring(r, r + t.length).toUpperCase() === t.toUpperCase();
				}
			};
		}
		function x(e, t, r, o, i) {
			var a = y(e, t);
			switch (i ? a.char(2).toUpperCase() : a.char(2)) {
				case "-":
					var s = a.getMatch(n.Comment);
					return s ? (r.comment(s, n.COMMENT_START.length, s.length - n.COMMENT_START.length - n.COMMENT_END.length), a.getIndex()) : o.fatalError("comment is not well-formed at position " + a.getIndex());
				case "[":
					var l = a.getMatch(n.CDSect);
					return l ? i || r.currentElement ? (r.startCDATA(), r.characters(l, n.CDATA_START.length, l.length - n.CDATA_START.length - n.CDATA_END.length), r.endCDATA(), a.getIndex()) : o.fatalError("CDATA outside of element") : o.fatalError("Invalid CDATA starting at position " + t);
				case "D":
					if (r.doc && r.doc.documentElement) return o.fatalError("Doctype not allowed inside or after documentElement at position " + a.getIndex());
					if (i ? !a.substringStartsWithCaseInsensitive(n.DOCTYPE_DECL_START) : !a.substringStartsWith(n.DOCTYPE_DECL_START)) return o.fatalError("Expected " + n.DOCTYPE_DECL_START + " at position " + a.getIndex());
					if (a.skip(n.DOCTYPE_DECL_START.length), a.skipBlanks() < 1) return o.fatalError("Expected whitespace after " + n.DOCTYPE_DECL_START + " at position " + a.getIndex());
					var c = {
						name: void 0,
						publicId: void 0,
						systemId: void 0,
						internalSubset: void 0
					};
					if (c.name = a.getMatch(n.Name), !c.name) return o.fatalError("doctype name missing or contains unexpected characters at position " + a.getIndex());
					if (i && "html" !== c.name.toLowerCase() && o.warning("Unexpected DOCTYPE in HTML document at position " + a.getIndex()), a.skipBlanks(), a.substringStartsWith(n.PUBLIC) || a.substringStartsWith(n.SYSTEM)) {
						var u = n.ExternalID_match.exec(a.substringFromIndex());
						if (!u) return o.fatalError("doctype external id is not well-formed at position " + a.getIndex());
						void 0 !== u.groups.SystemLiteralOnly ? c.systemId = u.groups.SystemLiteralOnly : (c.systemId = u.groups.SystemLiteral, c.publicId = u.groups.PubidLiteral), a.skip(u[0].length);
					} else if (i && a.substringStartsWithCaseInsensitive(n.SYSTEM)) {
						if (a.skip(n.SYSTEM.length), a.skipBlanks() < 1) return o.fatalError("Expected whitespace after " + n.SYSTEM + " at position " + a.getIndex());
						if (c.systemId = a.getMatch(n.ABOUT_LEGACY_COMPAT_SystemLiteral), !c.systemId) return o.fatalError("Expected " + n.ABOUT_LEGACY_COMPAT + " in single or double quotes after " + n.SYSTEM + " at position " + a.getIndex());
					}
					return i && c.systemId && !n.ABOUT_LEGACY_COMPAT_SystemLiteral.test(c.systemId) && o.warning("Unexpected doctype.systemId in HTML document at position " + a.getIndex()), i || (a.skipBlanks(), c.internalSubset = function(e, t) {
						function r(e, t) {
							var r = n.PI.exec(e.substringFromIndex());
							return r ? "xml" === r[1].toLowerCase() ? t.fatalError("xml declaration is only allowed at the start of the document, but found at position " + e.getIndex()) : (e.skip(r[0].length), r[0]) : t.fatalError("processing instruction is not well-formed at position " + e.getIndex());
						}
						var o = e.getSource();
						if ("[" === e.char()) {
							e.skip(1);
							for (var i = e.getIndex(); e.getIndex() < o.length;) {
								if (e.skipBlanks(), "]" === e.char()) {
									var a = o.substring(i, e.getIndex());
									return e.skip(1), a;
								}
								var s = null;
								if ("<" === e.char() && "!" === e.char(1)) switch (e.char(2)) {
									case "E":
										"L" === e.char(3) ? s = e.getMatch(n.elementdecl) : "N" === e.char(3) && (s = e.getMatch(n.EntityDecl));
										break;
									case "A":
										s = e.getMatch(n.AttlistDecl);
										break;
									case "N":
										s = e.getMatch(n.NotationDecl);
										break;
									case "-": s = e.getMatch(n.Comment);
								}
								else if ("<" === e.char() && "?" === e.char(1)) s = r(e, t);
								else {
									if ("%" !== e.char()) return t.fatalError("Error detected in Markup declaration");
									s = e.getMatch(n.PEReference);
								}
								if (!s) return t.fatalError("Error in internal subset at position " + e.getIndex());
							}
							return t.fatalError("doctype internal subset is not well-formed, missing ]");
						}
					}(a, o)), a.skipBlanks(), ">" !== a.char() ? o.fatalError("doctype not terminated with > at position " + a.getIndex()) : (a.skip(1), r.startDTD(c.name, c.publicId, c.systemId, c.internalSubset), r.endDTD(), a.getIndex());
				default: return o.fatalError("Not well-formed XML starting with \"<!\" at position " + t);
			}
		}
		function k(e, t, r, o) {
			var i = e.substring(t).match(n.PI);
			if (!i) return o.fatalError("Invalid processing instruction starting at position " + t);
			if ("xml" === i[1].toLowerCase()) {
				if (t > 0) return o.fatalError("processing instruction at position " + t + " is an xml declaration which is only at the start of the document");
				if (!n.XMLDecl.test(e.substring(t))) return o.fatalError("xml declaration is not well-formed");
			}
			return r.processingInstruction(i[1], i[2]), t + i[0].length;
		}
		function S() {
			this.attributeNames = Object.create(null);
		}
		S.prototype = {
			setTagName: function(e) {
				if (!n.QName_exact.test(e)) throw new Error("invalid tagName:" + e);
				this.tagName = e;
			},
			addValue: function(e, t, r) {
				if (!n.QName_exact.test(e)) throw new Error("invalid attribute:" + e);
				this.attributeNames[e] = this.length, this[this.length++] = {
					qName: e,
					value: t,
					offset: r
				};
			},
			length: 0,
			getLocalName: function(e) {
				return this[e].localName;
			},
			getLocator: function(e) {
				return this[e].locator;
			},
			getQName: function(e) {
				return this[e].qName;
			},
			getURI: function(e) {
				return this[e].uri;
			},
			getValue: function(e) {
				return this[e].value;
			}
		}, e.XMLReader = h, e.parseUtils = y, e.parseDoctypeCommentOrCData = x;
	}), m = a((e) => {
		var t = c(), n = p(), r = u(), o = f(), i = h(), a = n.DOMImplementation, s = t.hasDefaultHTMLNamespace, l = t.isHTMLMimeType, d = t.isValidMimeType, m = t.MIME_TYPE, g = t.NAMESPACE, w = r.ParseError, b = i.XMLReader;
		function v(e) {
			return e.replace(/\r[\n\u0085]/g, "\n").replace(/[\r\u0085\u2028\u2029]/g, "\n");
		}
		function y(e) {
			if (void 0 === (e = e || {}).locator && (e.locator = !0), this.assign = e.assign || t.assign, this.domHandler = e.domHandler || x, this.onError = e.onError || e.errorHandler, e.errorHandler && "function" != typeof e.errorHandler) throw new TypeError("errorHandler object is no longer supported, switch to onError!");
			e.errorHandler && e.errorHandler("warning", "The `errorHandler` option has been deprecated, use `onError` instead!", this), this.normalizeLineEndings = e.normalizeLineEndings || v, this.locator = !!e.locator, this.xmlns = this.assign(Object.create(null), e.xmlns);
		}
		function x(e) {
			var t = e || {};
			this.mimeType = t.mimeType || m.XML_APPLICATION, this.defaultNamespace = t.defaultNamespace || null, this.cdata = !1, this.currentElement = void 0, this.doc = void 0, this.locator = void 0, this.onError = t.onError;
		}
		function k(e, t) {
			t.lineNumber = e.lineNumber, t.columnNumber = e.columnNumber;
		}
		function S(e, t, n) {
			return "string" == typeof e ? e.substr(t, n) : e.length >= t + n || t ? new java.lang.String(e, t, n) + "" : e;
		}
		function N(e, t) {
			e.currentElement ? e.currentElement.appendChild(t) : e.doc.appendChild(t);
		}
		y.prototype.parseFromString = function(e, n) {
			if (!d(n)) throw new TypeError("DOMParser.parseFromString: the provided mimeType \"" + n + "\" is not valid.");
			var r = this.assign(Object.create(null), this.xmlns), i = o.XML_ENTITIES, a = r[""] || null;
			s(n) ? (i = o.HTML_ENTITIES, a = g.HTML) : n === m.XML_SVG_IMAGE && (a = g.SVG), r[""] = a, r.xml = r.xml || g.XML;
			var l = new this.domHandler({
				mimeType: n,
				defaultNamespace: a,
				onError: this.onError
			}), c = this.locator ? {} : void 0;
			this.locator && l.setDocumentLocator(c);
			var u = new b();
			return u.errorHandler = l, u.domBuilder = l, t.isHTMLMimeType(n) || "string" == typeof e || u.errorHandler.fatalError("source is not a string"), u.parse(this.normalizeLineEndings(String(e)), r, i), l.doc.documentElement || u.errorHandler.fatalError("missing root element"), l.doc;
		}, x.prototype = {
			startDocument: function() {
				var e = new a();
				this.doc = l(this.mimeType) ? e.createHTMLDocument(!1) : e.createDocument(this.defaultNamespace, "");
			},
			startElement: function(e, t, n, r) {
				var o = this.doc, i = o.createElementNS(e, n || t), a = r.length;
				N(this, i), this.currentElement = i, this.locator && k(this.locator, i);
				for (var s = 0; s < a; s++) {
					e = r.getURI(s);
					var l = r.getValue(s), c = (n = r.getQName(s), o.createAttributeNS(e, n));
					this.locator && k(r.getLocator(s), c), c.value = c.nodeValue = l, i.setAttributeNode(c);
				}
			},
			endElement: function(e, t, n) {
				this.currentElement = this.currentElement.parentNode;
			},
			startPrefixMapping: function(e, t) {},
			endPrefixMapping: function(e) {},
			processingInstruction: function(e, t) {
				var n = this.doc.createProcessingInstruction(e, t);
				this.locator && k(this.locator, n), N(this, n);
			},
			ignorableWhitespace: function(e, t, n) {},
			characters: function(e, t, n) {
				if (e = S.apply(this, arguments)) {
					if (this.cdata) var r = this.doc.createCDATASection(e);
					else r = this.doc.createTextNode(e);
					this.currentElement ? this.currentElement.appendChild(r) : /^\s*$/.test(e) && this.doc.appendChild(r), this.locator && k(this.locator, r);
				}
			},
			skippedEntity: function(e) {},
			endDocument: function() {
				this.doc.normalize();
			},
			setDocumentLocator: function(e) {
				e && (e.lineNumber = 0), this.locator = e;
			},
			comment: function(e, t, n) {
				e = S.apply(this, arguments);
				var r = this.doc.createComment(e);
				this.locator && k(this.locator, r), N(this, r);
			},
			startCDATA: function() {
				this.cdata = !0;
			},
			endCDATA: function() {
				this.cdata = !1;
			},
			startDTD: function(e, t, n, r) {
				var o = this.doc.implementation;
				if (o && o.createDocumentType) {
					var i = o.createDocumentType(e, t, n, r);
					this.locator && k(this.locator, i), N(this, i), this.doc.doctype = i;
				}
			},
			reportError: function(e, t) {
				if ("function" == typeof this.onError) try {
					this.onError(e, t, this);
				} catch (n) {
					throw new w("Reporting " + e + " \"" + t + "\" caused " + n, this.locator);
				}
				else console.error("[xmldom " + e + "]	" + t, function(e) {
					if (e) return "\n@#[line:" + e.lineNumber + ",col:" + e.columnNumber + "]";
				}(this.locator));
			},
			warning: function(e) {
				this.reportError("warning", e);
			},
			error: function(e) {
				this.reportError("error", e);
			},
			fatalError: function(e, t) {
				throw this.reportError("fatalError", e), new w(e, this.locator, t);
			}
		}, "endDTD,startEntity,endEntity,attributeDecl,elementDecl,externalEntityDecl,internalEntityDecl,resolveEntity,getExternalSubset,notationDecl,unparsedEntityDecl".replace(/\w+/g, function(e) {
			x.prototype[e] = function() {
				return null;
			};
		}), e.__DOMHandler = x, e.DOMParser = y, e.normalizeLineEndings = v, e.onErrorStopParsing = function(e) {
			if ("error" === e) throw "onErrorStopParsing";
		}, e.onWarningStopParsing = function() {
			throw "onWarningStopParsing";
		};
	}), g = a((e) => {
		var t = c();
		e.assign = t.assign, e.hasDefaultHTMLNamespace = t.hasDefaultHTMLNamespace, e.isHTMLMimeType = t.isHTMLMimeType, e.isValidMimeType = t.isValidMimeType, e.MIME_TYPE = t.MIME_TYPE, e.NAMESPACE = t.NAMESPACE;
		var n = u();
		e.DOMException = n.DOMException, e.DOMExceptionName = n.DOMExceptionName, e.ExceptionCode = n.ExceptionCode, e.ParseError = n.ParseError;
		var r = p();
		e.Attr = r.Attr, e.CDATASection = r.CDATASection, e.CharacterData = r.CharacterData, e.Comment = r.Comment, e.Document = r.Document, e.DocumentFragment = r.DocumentFragment, e.DocumentType = r.DocumentType, e.DOMImplementation = r.DOMImplementation, e.Element = r.Element, e.Entity = r.Entity, e.EntityReference = r.EntityReference, e.LiveNodeList = r.LiveNodeList, e.NamedNodeMap = r.NamedNodeMap, e.Node = r.Node, e.NodeList = r.NodeList, e.Notation = r.Notation, e.ProcessingInstruction = r.ProcessingInstruction, e.Text = r.Text, e.XMLSerializer = r.XMLSerializer;
		var o = m();
		e.DOMParser = o.DOMParser, e.normalizeLineEndings = o.normalizeLineEndings, e.onErrorStopParsing = o.onErrorStopParsing, e.onWarningStopParsing = o.onWarningStopParsing;
	}), w = s(l(), 1), b = g();
	const v = "_rels/.rels";
	function y(e) {
		return e.replaceAll("&", "&amp;").replaceAll("\"", "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
	}
	function x(e) {
		return e.replaceAll("\\", "/").replace(/^\/+/, "");
	}
	function k(e, t) {
		const n = t.replaceAll("\\", "/"), r = e?.includes("/") ? e.slice(0, e.lastIndexOf("/") + 1) : "", o = n.startsWith("/") ? n.slice(1) : `${r}${n}`, i = [];
		for (const a of o.split("/")) if (a && "." !== a) if (".." !== a) i.push(a);
		else {
			if (0 === i.length) return null;
			i.pop();
		}
		return i.join("/");
	}
	function S(e) {
		if ("_rels/.rels" === e) return null;
		const t = e.lastIndexOf("/_rels/");
		return t >= 0 && e.endsWith(".rels") ? `${e.slice(0, t)}/${e.slice(t + 7).slice(0, -5)}` : e.startsWith("_rels/") && e.endsWith(".rels") ? e.slice(6, -5) : void 0;
	}
	function N(e) {
		if (!e) return [];
		const t = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
		if (!t) return [];
		const n = [];
		for (let r = 0; r < t.childNodes.length; r += 1) {
			const e = t.childNodes[r];
			if (e?.nodeType !== e.ELEMENT_NODE) continue;
			const o = e;
			if ("Relationship" !== o.localName) continue;
			const i = o.getAttribute("Id"), a = o.getAttribute("Type"), s = o.getAttribute("Target");
			if (!i || !a || !s) continue;
			const l = o.getAttribute("TargetMode");
			n.push({
				id: i,
				type: a,
				target: s,
				targetMode: "External" === l ? "External" : "Internal"
			});
		}
		return n;
	}
	function E(e) {
		return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${e.map((e) => {
			const t = "External" === e.targetMode ? " TargetMode=\"External\"" : "";
			return `<Relationship Id="${y(e.id)}" Type="${y(e.type)}" Target="${y(e.target)}"${t}/>`;
		}).join("")}</Relationships>`;
	}
	function I(e, t, n) {
		return t.map((t) => {
			if ("External" === t.targetMode) return {
				...t,
				resolvedTarget: void 0
			};
			const r = k(e, t.target);
			return r ? {
				...t,
				resolvedTarget: r
			} : (n?.(t), t);
		});
	}
	const T = "http://schemas.openxmlformats.org/package/2006/metadata/core-properties", C = "http://purl.org/dc/terms/", $ = [
		{
			key: "created",
			ns: C,
			name: "created",
			prefix: "dcterms"
		},
		{
			key: "saved",
			ns: C,
			name: "modified",
			prefix: "dcterms"
		},
		{
			key: "printed",
			ns: T,
			name: "lastPrinted",
			prefix: "cp"
		}
	];
	function A(e) {
		const t = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/.exec(e.trim());
		if (!t) return;
		const [, n, r, o, i, a, s, l] = t, c = Number(n), u = Number(r), d = Number(o), p = [
			31,
			c % 4 != 0 || c % 100 == 0 && c % 400 != 0 ? 28 : 29,
			31,
			30,
			31,
			30,
			31,
			31,
			30,
			31,
			30,
			31
		][u - 1];
		if (c < 1 || !p || d < 1 || d > p || Number(i) > 23 || Number(a) > 59 || Number(s) > 59) return;
		if ("Z" !== l && (Number(l.slice(1, 3)) > 14 || Number(l.slice(4)) > 59 || 14 === Number(l.slice(1, 3)) && 0 !== Number(l.slice(4)))) return;
		const f = Date.parse(e.trim());
		return Number.isFinite(f) ? f : void 0;
	}
	function _(e, t, n) {
		const r = [];
		for (let o = 0; o < e.childNodes.length; o++) {
			const i = e.childNodes[o];
			if (1 === i?.nodeType) {
				const e = i;
				e.namespaceURI === t && e.localName === n && r.push(e);
			}
		}
		return r;
	}
	function P(e) {
		const t = function(e) {
			if (!(e.length > 1048576 || /<!DOCTYPE|<!ENTITY/i.test(e))) try {
				const t = new b.DOMParser().parseFromString(e, "application/xml"), n = t.documentElement;
				return "http://schemas.openxmlformats.org/package/2006/metadata/core-properties" === n?.namespaceURI && "coreProperties" === n.localName ? {
					doc: t,
					root: n
				} : void 0;
			} catch {
				return;
			}
		}(e);
		if (!t) return;
		const n = {};
		for (const { key: r, ns: o, name: i } of $) {
			const e = _(t.root, o, i);
			if (1 !== e.length) continue;
			const a = e[0];
			if (Array.from({ length: a.childNodes.length }, (e, t) => a.childNodes[t]).some((e) => 1 === e?.nodeType)) continue;
			const s = A(a.textContent ?? "");
			void 0 !== s && (n[r] = s);
		}
		return Object.keys(n).length ? n : void 0;
	}
	async function R(e) {
		const t = function(e) {
			const t = e.filter((e) => "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" === e.type);
			if (1 === t.length && "External" !== t[0].targetMode) return t[0].resolvedTarget;
		}(await async function(e) {
			return I(null, N(await e.file(v)?.async("string")));
		}(e));
		if (!t) return;
		const n = await e.file(t)?.async("string");
		return n ? P(n) : void 0;
	}
	function M(e, t = !1) {
		for (let n = 0; n < e.length; n += 1) {
			const r = e.charCodeAt(n);
			if (r <= 31 || t && 127 === r) return !0;
		}
		return !1;
	}
	const D = "http://purl.org/dc/elements/1.1/", L = T, O = "http://schemas.openxmlformats.org/officeDocument/2006/custom-properties", F = [
		{
			key: "Title",
			ns: D,
			tag: "title",
			prefix: "dc"
		},
		{
			key: "Subject",
			ns: D,
			tag: "subject",
			prefix: "dc"
		},
		{
			key: "Author",
			ns: D,
			tag: "creator",
			prefix: "dc"
		},
		{
			key: "Keywords",
			ns: L,
			tag: "keywords",
			prefix: "cp"
		},
		{
			key: "Comments",
			ns: D,
			tag: "description",
			prefix: "dc"
		},
		{
			key: "Category",
			ns: L,
			tag: "category",
			prefix: "cp"
		},
		{
			key: "LastSavedBy",
			ns: L,
			tag: "lastModifiedBy",
			prefix: "cp"
		},
		{
			key: "RevisionNumber",
			ns: L,
			tag: "revision",
			prefix: "cp"
		},
		{
			key: "ContentStatus",
			ns: L,
			tag: "contentStatus",
			prefix: "cp"
		}
	], B = (e) => e.length <= 4096 && !M(e, !0), U = (e) => e.length > 0 && e.length <= 128 && /^[\p{L}][\p{L}\p{N}_ .-]*$/u.test(e) && ![
		"__proto__",
		"constructor",
		"prototype"
	].includes(e.toLowerCase()), z = (e, t, n) => {
		const r = [];
		for (let o = 0; o < e.childNodes.length; o++) {
			const i = e.childNodes[o];
			if (1 === i?.nodeType) {
				const e = i;
				e.namespaceURI === t && e.localName === n && r.push(e);
			}
		}
		return r;
	}, j = (e, t, n) => {
		if (!(e.length > 1048576 || /<!DOCTYPE|<!ENTITY/i.test(e))) try {
			const r = new b.DOMParser().parseFromString(e, "application/xml"), o = r.documentElement;
			return o?.namespaceURI === t && o.localName === n ? {
				doc: r,
				root: o
			} : void 0;
		} catch {
			return;
		}
	}, H = (e) => {
		for (let n = 0; n < e.childNodes.length; n++) if (1 === e.childNodes[n]?.nodeType) return;
		const t = e.textContent ?? "";
		return B(t) ? t : void 0;
	}, q = (e) => {
		if ("http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes" !== e.namespaceURI) return;
		const t = H(e);
		if (void 0 !== t) switch (e.localName) {
			case "lpwstr":
			case "lpstr": return t;
			case "bool": return /^(true|1)$/i.test(t) ? "true" : /^(false|0)$/i.test(t) ? "false" : void 0;
			case "i4":
			case "int":
			case "i8":
			case "ui4":
			case "ui8": return /^-?(0|[1-9]\d{0,15})$/.test(t) && Number.isSafeInteger(Number(t)) ? t : void 0;
			case "r8":
			case "r4": return /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d{1,3})?$/.test(t) && Number.isFinite(Number(t)) ? t : void 0;
			default: return;
		}
	};
	function W(e, t) {
		const n = e.filter((e) => e.type === t);
		return 1 === n.length && "External" !== n[0]?.targetMode ? n[0]?.resolvedTarget : void 0;
	}
	async function X(e) {
		const t = await async function(e) {
			return I(null, N(await e.file(v)?.async("string")));
		}(e), n = W(t, "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties"), r = W(t, "http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties"), [o, i] = await Promise.all([n ? e.file(n)?.async("string") : void 0, r ? e.file(r)?.async("string") : void 0]), a = o ? function(e) {
			const t = j(e, L, "coreProperties")?.root;
			if (!t) return;
			const n = Object.create(null);
			for (const r of F) {
				const e = z(t, r.ns, r.tag);
				if (1 !== e.length) continue;
				const o = H(e[0]);
				void 0 !== o && (n[r.key] = o);
			}
			return Object.keys(n).length ? n : void 0;
		}(o) : void 0, s = i ? function(e) {
			const t = j(e, O, "Properties")?.root;
			if (!t) return;
			const n = z(t, O, "property");
			if (n.length > 256) return;
			const r = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Set();
			for (const a of n) {
				const e = a.getAttribute("name"), t = a.getAttribute("pid");
				if (!e || !U(e) || !t || !/^\d{1,9}$/.test(t) || Number(t) < 2 || o.has(t)) continue;
				o.add(t);
				const n = [];
				for (let r = 0; r < a.childNodes.length; r++) 1 === a.childNodes[r]?.nodeType && n.push(a.childNodes[r]);
				const i = 1 === n.length ? q(n[0]) : void 0, s = e.toLowerCase();
				r.has(s) ? r.set(s, null) : r.set(s, void 0 === i ? null : {
					name: e,
					value: i
				});
			}
			const i = Object.create(null);
			for (const a of r.values()) a && (i[a.name] = a.value);
			return Object.keys(i).length ? i : void 0;
		}(i) : void 0;
		return a || s ? {
			...a ? { core: a } : {},
			...s ? { custom: s } : {}
		} : void 0;
	}
	function V(e, t) {
		if (!e || !U(t)) return;
		const n = t.toLowerCase();
		let r, o = 0;
		for (const i of [e.core, e.custom]) for (const [e, t] of Object.entries(i ?? {})) if (e.toLowerCase() === n) {
			if (o++, "string" != typeof t || !B(t)) return;
			r = t;
		}
		return 1 === o ? r : void 0;
	}
	function G(e) {
		return `${e}:${crypto.randomUUID()}`;
	}
	function Z() {
		return G("bookmark");
	}
	function Y() {
		return G("comment");
	}
	function J(e = "") {
		return {
			id: G("run"),
			text: e,
			kind: "text"
		};
	}
	function Q(e = "") {
		return {
			id: G("paragraph"),
			type: "paragraph",
			runs: [J(e)]
		};
	}
	function K(e) {
		return {
			id: G("paragraph"),
			type: "paragraph",
			runs: e.length > 0 ? e.map((e) => function(e = "", t, n, r, o, i) {
				const a = {
					id: G("run"),
					text: e
				};
				return t && (a.styles = { ...t }), n ? {
					...a,
					kind: "image",
					image: { ...n }
				} : r ? {
					...a,
					kind: "textBox",
					textBox: r
				} : o ? {
					...a,
					kind: "nativeChart",
					nativeChart: o
				} : i ? {
					...a,
					kind: "nativeSmartArt",
					nativeSmartArt: i
				} : {
					...a,
					kind: "text"
				};
			}(e.text, e.styles, e.image, e.textBox, e.nativeChart, e.nativeSmartArt)) : [J("")]
		};
	}
	function ee(e, t = 1, n) {
		const r = {
			id: G("table-cell"),
			blocks: e.length > 0 ? e : [Q("")]
		};
		return t > 1 && (r.colSpan = t), n?.rowSpan && n.rowSpan > 1 && (r.rowSpan = n.rowSpan), n?.vMerge && (r.vMerge = n.vMerge), r;
	}
	function te(e, t) {
		const n = {
			id: G("table-row"),
			cells: e
		};
		return t?.isHeader && (n.isHeader = !0), n;
	}
	const ne = 96 / 72, re = 9525, oe = 12700, ie = 1440, ae = 1e5, se = 6e4, le = 14.6667, ce = (e) => ({
		width: .5,
		type: "solid",
		color: e
	});
	function ue(e, t, n) {
		const r = `${n ? "MediumShading1" : "LightShading"}-Accent${e}`, o = ce(n ? "#ffffff" : t.accent);
		return {
			id: r,
			name: `${n ? "Medium Shading 1" : "Light Shading"} Accent ${e}`,
			type: "table",
			qFormat: !0,
			uiPriority: (n ? 40 : 20) + e,
			tableStyle: {
				rowBandSize: 1,
				tblLook: {
					firstRow: !0,
					lastRow: !1,
					firstCol: !1,
					lastCol: !1,
					noHBand: !1,
					noVBand: !0
				},
				borders: {
					borderTop: o,
					borderRight: o,
					borderBottom: o,
					borderLeft: o,
					borderInsideH: o,
					borderInsideV: o
				},
				conditionalFormats: {
					wholeTable: { shading: n ? t.tint : "#ffffff" },
					firstRow: {
						shading: t.accent,
						textStyle: {
							bold: !0,
							color: "#ffffff"
						}
					},
					band1Horz: { shading: t.tint }
				}
			}
		};
	}
	const de = {
		TableNormal: {
			id: "TableNormal",
			name: "Table Normal",
			type: "table",
			isDefault: !0,
			uiPriority: 0,
			tableStyle: { tblLook: {
				firstRow: !1,
				lastRow: !1,
				firstCol: !1,
				lastCol: !1,
				noHBand: !0,
				noVBand: !0
			} }
		},
		TableGrid: {
			id: "TableGrid",
			name: "Table Grid",
			type: "table",
			qFormat: !0,
			uiPriority: 1,
			tableStyle: {
				borders: {
					borderTop: ce("#7f7f7f"),
					borderRight: ce("#7f7f7f"),
					borderBottom: ce("#7f7f7f"),
					borderLeft: ce("#7f7f7f"),
					borderInsideH: ce("#7f7f7f"),
					borderInsideV: ce("#7f7f7f")
				},
				tblLook: {
					firstRow: !1,
					lastRow: !1,
					firstCol: !1,
					lastCol: !1,
					noHBand: !0,
					noVBand: !0
				}
			}
		},
		...Object.fromEntries([
			{
				accent: "#4472c4",
				tint: "#d9e2f3"
			},
			{
				accent: "#ed7d31",
				tint: "#fce4d6"
			},
			{
				accent: "#a5a5a5",
				tint: "#e7e6e6"
			},
			{
				accent: "#ffc000",
				tint: "#fff2cc"
			},
			{
				accent: "#5b9bd5",
				tint: "#ddebf7"
			},
			{
				accent: "#70ad47",
				tint: "#e2f0d9"
			}
		].flatMap((e, t) => {
			const n = t + 1, r = ue(n, e, !1), o = ue(n, e, !0);
			return [[r.id, r], [o.id, o]];
		}))
	}, pe = {
		normal: {
			id: "normal",
			builtinStyle: "normal",
			name: "Normal",
			type: "paragraph",
			qFormat: !0,
			uiPriority: 0,
			paragraphStyle: {
				spacingAfter: 8,
				lineHeight: 1.15
			},
			textStyle: {
				fontFamily: "Calibri, sans-serif",
				fontSize: le
			}
		},
		header: {
			id: "header",
			builtinStyle: "header",
			name: "Header",
			type: "paragraph",
			semiHidden: !0,
			basedOn: "normal",
			nextStyle: "header",
			paragraphStyle: { spacingAfter: 0 }
		},
		footer: {
			id: "footer",
			builtinStyle: "footer",
			name: "Footer",
			type: "paragraph",
			semiHidden: !0,
			basedOn: "normal",
			nextStyle: "footer",
			paragraphStyle: { spacingAfter: 0 }
		},
		heading1: {
			id: "heading1",
			builtinStyle: "heading1",
			name: "Heading 1",
			type: "paragraph",
			qFormat: !0,
			uiPriority: 10,
			basedOn: "normal",
			nextStyle: "normal",
			paragraphStyle: {
				spacingBefore: 24,
				spacingAfter: 0
			},
			textStyle: {
				fontFamily: "Calibri Light, sans-serif",
				fontSize: 27,
				color: "#2e74b5"
			}
		},
		heading2: {
			id: "heading2",
			builtinStyle: "heading2",
			name: "Heading 2",
			type: "paragraph",
			qFormat: !0,
			uiPriority: 11,
			basedOn: "normal",
			nextStyle: "normal",
			paragraphStyle: {
				spacingBefore: 13,
				spacingAfter: 0
			},
			textStyle: {
				fontFamily: "Calibri Light, sans-serif",
				fontSize: 17,
				color: "#2e74b5"
			}
		},
		heading3: {
			id: "heading3",
			builtinStyle: "heading3",
			name: "Heading 3",
			type: "paragraph",
			qFormat: !0,
			uiPriority: 12,
			basedOn: "normal",
			nextStyle: "normal",
			paragraphStyle: {
				spacingBefore: 13,
				spacingAfter: 0
			},
			textStyle: {
				fontFamily: "Calibri Light, sans-serif",
				fontSize: 16,
				color: "#1f4d78"
			}
		},
		footnoteText: {
			id: "footnoteText",
			builtinStyle: "footnoteText",
			name: "Footnote Text",
			type: "paragraph",
			semiHidden: !0,
			basedOn: "normal",
			nextStyle: "footnoteText",
			paragraphStyle: {
				spacingAfter: 0,
				lineHeight: 1
			},
			textStyle: { fontSize: 10 }
		},
		footnoteReference: {
			id: "footnoteReference",
			builtinStyle: "footnoteReference",
			name: "Footnote Reference",
			type: "character",
			semiHidden: !0,
			basedOn: "normal",
			textStyle: { superscript: !0 }
		},
		Caption: {
			id: "Caption",
			builtinStyle: "caption",
			name: "Caption",
			type: "paragraph",
			qFormat: !0,
			uiPriority: 35,
			basedOn: "normal",
			nextStyle: "normal",
			paragraphStyle: {
				align: "center",
				spacingBefore: 4,
				spacingAfter: 8
			},
			textStyle: {
				fontFamily: "Calibri, sans-serif",
				fontSize: 12,
				italic: !0
			}
		},
		...de
	};
	function fe(e, t = "value") {
		const n = e && "object" == typeof e && "type" in e ? e.type : e;
		throw new Error(`Unhandled ${t}: ${String(n)}`);
	}
	function he(e) {
		return "footnoteReference" === e.kind ? e.footnoteReference : void 0;
	}
	function me(e) {
		return "endnoteReference" === e.kind ? e.endnoteReference : void 0;
	}
	const ge = "asset:";
	const we = {
		styleId: void 0,
		bold: !1,
		italic: !1,
		underline: !1,
		underlineStyle: null,
		underlineColor: null,
		strike: !1,
		doubleStrike: !1,
		superscript: !1,
		subscript: !1,
		smallCaps: !1,
		allCaps: !1,
		hidden: !1,
		noProof: !1,
		webHidden: !1,
		specVanish: !1,
		rtl: !1,
		complexScript: !1,
		snapToGrid: !0,
		fitText: null,
		emphasisMark: null,
		textBorder: null,
		outline: !1,
		shadow: !1,
		emboss: !1,
		imprint: !1,
		textEffect: null,
		characterScale: null,
		characterSpacing: null,
		baselineShift: null,
		kerningThreshold: null,
		ligatures: null,
		numberSpacing: null,
		numberForm: null,
		stylisticSet: null,
		contextualAlternates: !1,
		fontFamily: "Calibri, sans-serif",
		fontSize: le,
		color: "#000000",
		highlight: null,
		shading: null,
		language: null,
		link: null
	}, be = {
		styleId: void 0,
		align: "left",
		spacingBefore: 0,
		spacingAfter: 8,
		contextualSpacing: !1,
		lineHeight: 1.15,
		lineRule: null,
		lineGridPitch: null,
		lineGridType: null,
		snapToGrid: !0,
		indentLeft: 0,
		indentRight: 0,
		indentFirstLine: 0,
		indentHanging: 0,
		mirrorIndents: !1,
		shading: null,
		borderTop: null,
		borderRight: null,
		borderBottom: null,
		borderLeft: null,
		tabs: null,
		pageBreakBefore: !1,
		keepWithNext: !1,
		keepLinesTogether: !1,
		widowControl: !0,
		textDirection: null,
		outlineLevel: null,
		suppressLineNumbers: !1,
		suppressAutoHyphens: !1,
		bidi: !1,
		kinsoku: !0,
		wordWrap: !0,
		overflowPunct: !0,
		topLinePunct: !1,
		autoSpaceDE: !0,
		autoSpaceDN: !0,
		adjustRightInd: !0,
		textAlignment: null,
		textboxTightWrap: null,
		divId: null,
		conditionalStyle: null,
		borderBetween: null,
		borderBar: null,
		framePrXml: null
	}, ve = {
		width: 816,
		height: 1056,
		orientation: "portrait",
		margins: {
			top: 96,
			right: 96,
			bottom: 96,
			left: 96,
			header: 48,
			footer: 48,
			gutter: 0
		}
	};
	function ye(e) {
		const t = e.orientation ?? (n = e.width, r = e.height, n > r ? "landscape" : "portrait");
		var n, r;
		const o = "landscape" === t && e.width < e.height || "portrait" === t && e.width > e.height;
		return {
			width: o ? e.height : e.width,
			height: o ? e.width : e.height,
			orientation: t,
			margins: {
				top: e.margins.top,
				right: e.margins.right,
				bottom: e.margins.bottom,
				left: e.margins.left,
				header: e.margins.header,
				footer: e.margins.footer,
				gutter: e.margins.gutter
			},
			...e.columns ? { columns: e.columns } : {}
		};
	}
	function xe(e) {
		const t = e.pageSettings;
		return ye({
			width: t?.width ?? ve.width,
			height: t?.height ?? ve.height,
			orientation: t?.orientation ?? ve.orientation,
			margins: {
				top: t?.margins.top ?? ve.margins.top,
				right: t?.margins.right ?? ve.margins.right,
				bottom: t?.margins.bottom ?? ve.margins.bottom,
				left: t?.margins.left ?? ve.margins.left,
				header: t?.margins.header ?? ve.margins.header,
				footer: t?.margins.footer ?? ve.margins.footer,
				gutter: t?.margins.gutter ?? ve.margins.gutter
			},
			...t?.columns ? { columns: t.columns } : {}
		});
	}
	function ke(e) {
		return e.runs.map((e) => e.text).join("");
	}
	function Se(e) {
		return e.runs.reduce((e, t) => e + t.text.length, 0);
	}
	function Ne(e, t) {
		const n = Math.max(0, Math.min(t, Se(e)));
		let r = 0;
		for (const i of e.runs) {
			const t = r + i.text.length;
			if (n <= t) return {
				paragraphId: e.id,
				runId: i.id,
				offset: n - r
			};
			r = t;
		}
		const o = e.runs[e.runs.length - 1];
		return {
			paragraphId: e.id,
			runId: o.id,
			offset: o.text.length
		};
	}
	function Ee(e, t) {
		const n = function(e, t) {
			const n = e.runs.findIndex((e) => e.id === t);
			return -1 === n ? 0 : n;
		}(e, t.runId);
		let r = 0;
		for (let i = 0; i < n; i += 1) r += e.runs[i]?.text.length ?? 0;
		const o = e.runs[n];
		return r + Math.max(0, Math.min(t.offset, o?.text.length ?? 0));
	}
	function Ie() {
		return { merge(e, t) {
			if (!t) return { ...e };
			const n = { ...e };
			for (const [r, o] of Object.entries(t)) void 0 !== o && (n[r] = o);
			return n;
		} };
	}
	const Te = Ie(), Ce = Ie();
	function $e(e, t) {
		return Te.merge(e, t);
	}
	function Ae(e, t) {
		const n = Ce.merge(e, t);
		if (Array.isArray(t?.tabs)) {
			const r = [...e.tabs ?? []];
			for (const e of t.tabs) {
				const t = r.findIndex((t) => Math.abs(t.position - e.position) < 1e-6);
				t >= 0 && r.splice(t, 1), r.push(e);
			}
			n.tabs = r.sort((e, t) => e.position - t.position);
		}
		return n;
	}
	function _e(e) {
		if (!e) return;
		const t = Object.values(e).find((e) => "paragraph" === e.type && "normal" === e.id.toLowerCase());
		if (t) return t.id;
		const n = Object.values(e).find((e) => "paragraph" === e.type && "normal" === e.name.toLowerCase());
		return n ? n.id : void 0;
	}
	function Pe(e, t) {
		if (!e || !t || !t[e]) return {};
		const n = t[e];
		return {
			...n.basedOn ? Pe(n.basedOn, t) : {},
			...n.textStyle ?? {}
		};
	}
	function Re(e, t) {
		if (!e || !t || !t[e]) return {};
		const n = t[e];
		return Ae(n.basedOn ? Re(n.basedOn, t) : {}, n.paragraphStyle);
	}
	function Me(e, t, n) {
		const r = $e($e(Pe(t ?? _e(n), n), Pe(e?.styleId, n)), e);
		return {
			...we,
			...r
		};
	}
	function De(e, t) {
		const n = e?.styleId ?? _e(t), r = Ae(Re(n, t), {
			...e,
			styleId: n
		});
		return {
			...be,
			...r
		};
	}
	function Le(e, t) {
		if (!t) return "";
		if (!t.startsWith("asset:")) return t;
		const n = t.slice(6);
		return (e?.assets?.[n])?.url ?? t;
	}
	function Oe(e) {
		return e.sections && e.sections.length > 0 ? e.sections.map((e) => ({
			...e,
			pageSettings: ye(e.pageSettings)
		})) : [{
			id: "section:default",
			blocks: [],
			pageSettings: xe(e)
		}];
	}
	function Fe(e) {
		return Oe(e);
	}
	function Be(e) {
		if ("paragraph" === e.type) return [e];
		const t = [];
		return Ue(e, t), t;
	}
	function Ue(e, t) {
		for (const n of e.rows) for (const e of n.cells) for (const n of e.blocks) "paragraph" === n.type ? t.push(n) : "table" === n.type ? Ue(n, t) : fe(n, "block");
	}
	function ze(e) {
		return e ? e.flatMap(Be) : [];
	}
	var je = class {
		document;
		index = /* @__PURE__ */ new Map();
		constructor(e) {
			this.document = e;
		}
		build() {
			return Fe(this.document).forEach((e, t) => {
				this.indexZone({
					zone: "header",
					blocks: e.header
				}, t), this.indexZone({
					zone: "header",
					blocks: e.firstPageHeader
				}, t), this.indexZone({
					zone: "header",
					blocks: e.evenPageHeader
				}, t), this.indexZone({
					zone: "main",
					blocks: e.blocks
				}, t), this.indexZone({
					zone: "footer",
					blocks: e.footer
				}, t), this.indexZone({
					zone: "footer",
					blocks: e.firstPageFooter
				}, t), this.indexZone({
					zone: "footer",
					blocks: e.evenPageFooter
				}, t);
			}), this.indexFootnotes(), this.index;
		}
		indexZone(e, t) {
			if (!e.blocks) return;
			let n = 0;
			e.blocks.forEach((r, o) => {
				n = this.indexTopLevelBlock(r, o, {
					sectionIndex: t,
					zone: e.zone,
					footnoteId: e.footnoteId,
					startIndex: n
				});
			});
		}
		indexTable(e, t, n) {
			let r = t.startIndex;
			return e.rows.forEach((e, o) => {
				e.cells.forEach((e, i) => {
					const a = {
						tableBlockIndex: n.currentTableBlockIndex,
						rowIndex: o,
						cellIndex: i
					}, s = [...n.tablePath, a];
					e.blocks.forEach((e, n) => {
						if ("paragraph" === e.type) {
							const o = s[0];
							this.recordParagraph(e, {
								sectionIndex: t.sectionIndex,
								zone: t.zone,
								paragraphIndexInSection: r,
								footnoteId: t.footnoteId
							}, {
								blockIndex: o.tableBlockIndex,
								rowIndex: o.rowIndex,
								cellIndex: o.cellIndex,
								paragraphIndex: n,
								tablePath: s
							}), r += 1;
							return;
						}
						r = this.indexTable(e, {
							...t,
							startIndex: r
						}, {
							currentTableBlockIndex: n,
							tablePath: s
						});
					});
				});
			}), r;
		}
		indexTopLevelBlock(e, t, n) {
			switch (e.type) {
				case "paragraph": return this.recordParagraph(e, {
					sectionIndex: n.sectionIndex,
					zone: n.zone,
					paragraphIndexInSection: n.startIndex,
					footnoteId: n.footnoteId
				}, null), n.startIndex + 1;
				case "table": return this.indexTable(e, n, {
					currentTableBlockIndex: t,
					tablePath: []
				});
				default: return fe(e, "block");
			}
		}
		recordParagraph(e, t, n) {
			this.index.set(e.id, {
				paragraph: e,
				location: t,
				tableLocation: n
			});
		}
		indexFootnotes() {
			const e = this.document.footnotes?.items;
			if (e) for (const t of Object.keys(e)) {
				const n = e[t];
				n && this.indexZone({
					zone: "footnote",
					blocks: n.blocks,
					footnoteId: t
				}, 0);
			}
		}
	};
	const He = new class {
		indexMap = /* @__PURE__ */ new WeakMap();
		paragraphsMap = /* @__PURE__ */ new WeakMap();
		getIndex(e) {
			return this.indexMap.get(e);
		}
		setIndex(e, t) {
			this.indexMap.set(e, t);
		}
		getParagraphs(e) {
			return this.paragraphsMap.get(e);
		}
		setParagraphs(e, t) {
			this.paragraphsMap.set(e, t);
		}
	}();
	function qe(e) {
		const t = He.getParagraphs(e);
		if (t) return t;
		const n = Fe(e).flatMap((e) => function(e) {
			return [
				...ze(e.header),
				...ze(e.firstPageHeader),
				...ze(e.evenPageHeader),
				...e.blocks.flatMap(Be),
				...ze(e.footer),
				...ze(e.firstPageFooter),
				...ze(e.evenPageFooter)
			];
		}(e)), r = e.footnotes?.items, o = [...n, ...r ? Object.values(r).flatMap((e) => e.blocks.flatMap(Be)) : []];
		return He.setParagraphs(e, o), o;
	}
	function We(e, t) {
		const n = function(e) {
			const t = He.getIndex(e);
			if (t) return t;
			const n = new je(e).build();
			return He.setIndex(e, n), n;
		}(e).get(t);
		return n ? n.location : null;
	}
	const Xe = [
		"decimal",
		"decimalZero",
		"decimalFullWidth",
		"decimalFullWidth2",
		"decimalHalfWidth",
		"decimalEnclosedCircle",
		"decimalEnclosedCircleChinese",
		"decimalEnclosedFullstop",
		"decimalEnclosedParen",
		"lowerLetter",
		"upperLetter",
		"lowerRoman",
		"upperRoman",
		"ordinal",
		"ordinalText",
		"cardinalText",
		"chicago",
		"hex",
		"ideographDigital",
		"ideographEnclosedCircle",
		"ideographTraditional",
		"ideographLegal",
		"ideographZodiac",
		"ideographZodiac2",
		"ideographZodiac3",
		"aiueo",
		"aiueoFullWidth",
		"iroha",
		"irohaFullWidth",
		"chosung",
		"ganada",
		"hebrew1",
		"hebrew2",
		"russianLower",
		"russianUpper",
		"koreanDigital",
		"koreanDigital2",
		"japaneseCounting",
		"japaneseDigitalTenThousand",
		"chineseCounting",
		"chineseCountingThousand",
		"chineseLegalSimplified",
		"koreanCounting",
		"koreanLegal",
		"taiwaneseCounting",
		"taiwaneseCountingThousand",
		"taiwaneseDigital",
		"thaiCounting",
		"thaiLetters",
		"thaiNumbers",
		"vietnameseCounting",
		"bullet",
		"none"
	], Ve = /* @__PURE__ */ new Set(["bullet", "none"]), Ge = /* @__PURE__ */ new Set([
		"decimal",
		"decimalZero",
		"decimalFullWidth",
		"decimalFullWidth2",
		"decimalHalfWidth"
	]), Ze = /* @__PURE__ */ new Set([
		"decimalEnclosedCircle",
		"decimalEnclosedCircleChinese",
		"decimalEnclosedFullstop",
		"decimalEnclosedParen"
	]), Ye = /* @__PURE__ */ new Set(["lowerLetter", "upperLetter"]), Je = /* @__PURE__ */ new Set(["lowerRoman", "upperRoman"]), Qe = /* @__PURE__ */ new Set(["ordinal", "ordinalText"]), Ke = /* @__PURE__ */ new Set(["cardinalText"]), et = /* @__PURE__ */ new Set(["chicago"]), tt = /* @__PURE__ */ new Set(["hex"]), nt = /* @__PURE__ */ new Set([
		"ideographDigital",
		"ideographEnclosedCircle",
		"ideographTraditional",
		"ideographLegal",
		"ideographZodiac",
		"ideographZodiac2",
		"ideographZodiac3"
	]), rt = /* @__PURE__ */ new Set([
		"aiueo",
		"aiueoFullWidth",
		"iroha",
		"irohaFullWidth",
		"chosung",
		"ganada",
		"hebrew1",
		"hebrew2",
		"russianLower",
		"russianUpper"
	]), ot = /* @__PURE__ */ new Set([
		"koreanDigital",
		"koreanDigital2",
		"japaneseCounting",
		"japaneseDigitalTenThousand",
		"chineseCounting",
		"chineseCountingThousand",
		"chineseLegalSimplified",
		"koreanCounting",
		"koreanLegal",
		"taiwaneseCounting",
		"taiwaneseCountingThousand",
		"taiwaneseDigital",
		"thaiCounting",
		"thaiLetters",
		"thaiNumbers",
		"vietnameseCounting"
	]);
	function it(e) {
		return void 0 !== e && Xe.includes(e);
	}
	function at(e) {
		return it(e) ? Ve.has(e) ? "counterless" : Ge.has(e) ? "decimal" : Ze.has(e) ? "enclosedDecimal" : Ye.has(e) ? "alphabetic" : Je.has(e) ? "roman" : Qe.has(e) ? "ordinalText" : Ke.has(e) ? "cardinalText" : et.has(e) ? "chicago" : tt.has(e) ? "hex" : nt.has(e) ? "ideographic" : rt.has(e) ? "alphabeticSequence" : ot.has(e) ? "countingSystem" : "unknown" : "unknown";
	}
	const st = /* @__PURE__ */ new Map();
	function lt(e) {
		return (e ?? "").trim().replace(/_/g, "-").toLowerCase();
	}
	function ct(e, t) {
		const n = lt(e);
		n && st.set(n, {
			...st.get(n),
			...t
		});
	}
	const ut = [
		"zero",
		"one",
		"two",
		"three",
		"four",
		"five",
		"six",
		"seven",
		"eight",
		"nine",
		"ten",
		"eleven",
		"twelve",
		"thirteen",
		"fourteen",
		"fifteen",
		"sixteen",
		"seventeen",
		"eighteen",
		"nineteen"
	], dt = [
		"",
		"",
		"twenty",
		"thirty",
		"forty",
		"fifty",
		"sixty",
		"seventy",
		"eighty",
		"ninety"
	], pt = [
		"zeroth",
		"first",
		"second",
		"third",
		"fourth",
		"fifth",
		"sixth",
		"seventh",
		"eighth",
		"ninth",
		"tenth",
		"eleventh",
		"twelfth",
		"thirteenth",
		"fourteenth",
		"fifteenth",
		"sixteenth",
		"seventeenth",
		"eighteenth",
		"nineteenth",
		"twentieth"
	], ft = [
		"zero",
		"um",
		"dois",
		"três",
		"quatro",
		"cinco",
		"seis",
		"sete",
		"oito",
		"nove",
		"dez",
		"onze",
		"doze",
		"treze",
		"quatorze",
		"quinze",
		"dezesseis",
		"dezessete",
		"dezoito",
		"dezenove",
		"vinte"
	], ht = [
		"",
		"",
		"vinte",
		"trinta",
		"quarenta",
		"cinquenta",
		"sessenta",
		"setenta",
		"oitenta",
		"noventa"
	], mt = [
		"zero",
		"primeiro",
		"segundo",
		"terceiro",
		"quarto",
		"quinto",
		"sexto",
		"sétimo",
		"oitavo",
		"nono",
		"décimo",
		"décimo primeiro",
		"décimo segundo",
		"décimo terceiro",
		"décimo quarto",
		"décimo quinto",
		"décimo sexto",
		"décimo sétimo",
		"décimo oitavo",
		"décimo nono",
		"vigésimo"
	];
	function gt(e) {
		const t = Math.abs(e), n = t % 100;
		if (n >= 11 && n <= 13) return `${e}th`;
		switch (t % 10) {
			case 1: return `${e}st`;
			case 2: return `${e}nd`;
			case 3: return `${e}rd`;
			default: return `${e}th`;
		}
	}
	function wt(e) {
		if (e < 20) return ut[e];
		const t = Math.floor(e / 10), n = e % 10;
		return 0 === n ? dt[t] : `${dt[t]} ${ut[n]}`;
	}
	function bt(e) {
		if (e < 0 || e > 999) return null;
		if (e < 100) return wt(e);
		const t = Math.floor(e / 100), n = e % 100, r = `${ut[t]} hundred`;
		return 0 === n ? r : `${r} ${wt(n)}`;
	}
	const vt = [
		"",
		"cento",
		"duzentos",
		"trezentos",
		"quatrocentos",
		"quinhentos",
		"seiscentos",
		"setecentos",
		"oitocentos",
		"novecentos"
	];
	function yt(e) {
		if (e < 20) return ft[e];
		const t = Math.floor(e / 10), n = e % 10;
		return 0 === n ? ht[t] : `${ht[t]} e ${ft[n]}`;
	}
	function xt(e) {
		if (e < 0 || e > 999) return null;
		if (e < 100) return yt(e);
		if (100 === e) return "cem";
		const t = Math.floor(e / 100), n = e % 100, r = vt[t];
		return 0 === n ? r : `${r} e ${yt(n)}`;
	}
	const kt = [
		"cero",
		"uno",
		"dos",
		"tres",
		"cuatro",
		"cinco",
		"seis",
		"siete",
		"ocho",
		"nueve",
		"diez",
		"once",
		"doce",
		"trece",
		"catorce",
		"quince",
		"dieciséis",
		"diecisiete",
		"dieciocho",
		"diecinueve",
		"veinte"
	], St = [
		"veintiuno",
		"veintidós",
		"veintitrés",
		"veinticuatro",
		"veinticinco",
		"veintiséis",
		"veintisiete",
		"veintiocho",
		"veintinueve"
	], Nt = [
		"",
		"",
		"",
		"treinta",
		"cuarenta",
		"cincuenta",
		"sesenta",
		"setenta",
		"ochenta",
		"noventa"
	], Et = [
		"cero",
		"primero",
		"segundo",
		"tercero",
		"cuarto",
		"quinto",
		"sexto",
		"séptimo",
		"octavo",
		"noveno",
		"décimo",
		"undécimo",
		"duodécimo",
		"decimotercero",
		"decimocuarto",
		"decimoquinto",
		"decimosexto",
		"decimoséptimo",
		"decimoctavo",
		"decimonoveno",
		"vigésimo"
	];
	function It(e) {
		if (e < 0 || e > 999) return null;
		if (e < 21) return kt[e];
		if (e < 30) return St[e - 21];
		if (e < 100) {
			const t = Math.floor(e / 10), n = e % 10;
			return 0 === n ? Nt[t] : `${Nt[t]} y ${kt[n]}`;
		}
		if (100 === e) return "cien";
		const t = Math.floor(e / 100), n = e % 100, r = 1 === t ? "ciento" : `${kt[t]}cientos`;
		return 0 === n ? r : `${r} ${It(n)}`;
	}
	const Tt = [
		"zéro",
		"un",
		"deux",
		"trois",
		"quatre",
		"cinq",
		"six",
		"sept",
		"huit",
		"neuf",
		"dix",
		"onze",
		"douze",
		"treize",
		"quatorze",
		"quinze",
		"seize",
		"dix-sept",
		"dix-huit",
		"dix-neuf"
	], Ct = [
		"",
		"",
		"vingt",
		"trente",
		"quarante",
		"cinquante",
		"soixante"
	], $t = [
		"zéro",
		"premier",
		"deuxième",
		"troisième",
		"quatrième",
		"cinquième",
		"sixième",
		"septième",
		"huitième",
		"neuvième",
		"dixième",
		"onzième",
		"douzième",
		"treizième",
		"quatorzième",
		"quinzième",
		"seizième",
		"dix-septième",
		"dix-huitième",
		"dix-neuvième",
		"vingtième"
	];
	function At(e) {
		if (e < 20) return Tt[e];
		if (e < 70) {
			const t = Math.floor(e / 10), n = e % 10;
			return 0 === n ? Ct[t] : 1 === n ? `${Ct[t]} et un` : `${Ct[t]}-${Tt[n]}`;
		}
		if (e < 80) {
			const t = e - 60;
			return 11 === t ? "soixante et onze" : `soixante-${At(t)}`;
		}
		const t = e - 80;
		return 0 === t ? "quatre-vingts" : `quatre-vingt-${At(t)}`;
	}
	function _t(e) {
		if (e < 0 || e > 999) return null;
		if (e < 100) return At(e);
		if (100 === e) return "cent";
		const t = Math.floor(e / 100), n = e % 100, r = 1 === t ? "cent" : `${Tt[t]} cent`;
		return 0 === n ? 1 === t ? "cent" : `${r}s` : `${r} ${At(n)}`;
	}
	function Pt(e) {
		return e < 1 || e > 20 ? null : pt[e];
	}
	function Rt(e) {
		return e < 1 || e > 20 ? null : mt[e];
	}
	ct("en-US", {
		ordinal: gt,
		cardinal: bt,
		ordinalText: Pt,
		chicago: (e) => e >= 1 && e <= 10 ? bt(e) : String(e)
	}), ct("pt-BR", {
		ordinal: (e) => `${e}º`,
		cardinal: xt,
		ordinalText: Rt,
		chicago: (e) => e >= 1 && e <= 10 ? xt(e) : String(e)
	}), ct("pt", {
		ordinal: (e) => `${e}º`,
		cardinal: xt,
		ordinalText: Rt,
		chicago: (e) => e >= 1 && e <= 10 ? xt(e) : String(e)
	}), ct("en", {
		ordinal: gt,
		cardinal: bt,
		ordinalText: Pt,
		chicago: (e) => e >= 1 && e <= 10 ? bt(e) : String(e)
	}), ct("es-ES", {
		ordinal: (e) => `${e}º`,
		cardinal: It,
		ordinalText: (e) => e >= 1 && e <= 20 ? Et[e] : null,
		chicago: (e) => e >= 1 && e <= 10 ? It(e) : String(e)
	}), ct("es", {
		ordinal: (e) => `${e}º`,
		cardinal: It,
		ordinalText: (e) => e >= 1 && e <= 20 ? Et[e] : null,
		chicago: (e) => e >= 1 && e <= 10 ? It(e) : String(e)
	}), ct("fr-FR", {
		ordinal: (e) => 1 === e ? "1er" : `${e}e`,
		cardinal: _t,
		ordinalText: (e) => e >= 1 && e <= 20 ? $t[e] : null,
		chicago: (e) => e >= 1 && e <= 10 ? _t(e) : String(e)
	}), ct("fr", {
		ordinal: (e) => 1 === e ? "1er" : `${e}e`,
		cardinal: _t,
		ordinalText: (e) => e >= 1 && e <= 20 ? $t[e] : null,
		chicago: (e) => e >= 1 && e <= 10 ? _t(e) : String(e)
	});
	const Mt = [
		[1e3, "M"],
		[900, "CM"],
		[500, "D"],
		[400, "CD"],
		[100, "C"],
		[90, "XC"],
		[50, "L"],
		[40, "XL"],
		[10, "X"],
		[9, "IX"],
		[5, "V"],
		[4, "IV"],
		[1, "I"]
	];
	function Dt(e) {
		if (e <= 0 || e >= 4e3) return String(e);
		let t = e, n = "";
		for (const [r, o] of Mt) for (; t >= r;) n += o, t -= r;
		return n;
	}
	function Lt(e) {
		if (e <= 0) return String(e);
		let t = e, n = "";
		for (; t > 0;) n = String.fromCharCode(65 + (t - 1) % 26) + n, t = Math.floor((t - 1) / 26);
		return n;
	}
	const Ot = Array.from("イロハニホヘトチリヌルヲワカヨタレソツネナラムウヰノオクヤマケフコエテアサキユメミシヱヒモセスン"), Ft = Array.from("いろはにほへとちりぬるをわかよたれそつねならむうゐのおくやまけふこえてあさきゆめみしゑひもせすん"), Bt = Array.from("ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ"), Ut = Array.from("가나다라마바사아자차카타파하"), zt = Array.from("אבגדהוזחטיכלמנסעפצקרשת"), jt = Array.from("абвгдежзийклмнопрстуфхцчшщъыьэюя"), Ht = Array.from("子丑寅卯辰巳午未申酉戌亥"), qt = Array.from("〇一二三四五六七八九"), Wt = Array.from("壱弐参肆伍陸漆捌玖"), Xt = Array.from("壹貳參肆伍陸柒捌玖");
	function Vt(e, t) {
		if (t <= 0 || 0 === e.length) return String(t);
		const n = (t - 1) % e.length, r = Math.floor((t - 1) / e.length);
		return `${r > 0 ? r + 1 : ""}${e[n]}`;
	}
	function Gt(e) {
		if (e <= 0) return String(e);
		if (e < 10) return qt[e];
		if (10 === e) return "十";
		if (e < 20) return `十${qt[e - 10]}`;
		if (e < 100) {
			const t = Math.floor(e / 10), n = e % 10;
			return `${qt[t]}十${n ? qt[n] : ""}`;
		}
		return tn(e, Zt);
	}
	const Zt = {
		digits: [
			"零",
			"一",
			"二",
			"三",
			"四",
			"五",
			"六",
			"七",
			"八",
			"九"
		],
		zero: "零",
		ten: "十",
		hundred: "百",
		thousand: "千",
		tenThousand: "万",
		hundredMillion: "亿"
	}, Yt = {
		...Zt,
		tenThousand: "萬",
		hundredMillion: "億"
	}, Jt = {
		...Zt,
		zero: "",
		tenThousand: "万",
		hundredMillion: "億",
		dropLeadingOne: "hundreds"
	}, Qt = {
		digits: [
			"零",
			"壹",
			"貳",
			"參",
			"肆",
			"伍",
			"陸",
			"柒",
			"捌",
			"玖"
		],
		zero: "零",
		ten: "拾",
		hundred: "佰",
		thousand: "仟",
		tenThousand: "萬",
		hundredMillion: "億"
	}, Kt = {
		digits: [
			"영",
			"일",
			"이",
			"삼",
			"사",
			"오",
			"육",
			"칠",
			"팔",
			"구"
		],
		zero: "",
		ten: "십",
		hundred: "백",
		thousand: "천",
		tenThousand: "만",
		hundredMillion: "억",
		dropLeadingOne: "all"
	};
	function en(e, t) {
		const n = [
			"",
			t.ten,
			t.hundred,
			t.thousand
		];
		let r = "", o = !1;
		for (let i = 3; i >= 0; i -= 1) {
			const a = Math.floor(e / 10 ** i) % 10;
			0 !== a ? (o && t.zero && (r += t.zero, o = !1), r += t.digits[a] + n[i]) : r && (o = !0);
		}
		return r;
	}
	function tn(e, t) {
		if (!Number.isSafeInteger(e) || e <= 0 || e >= 1e8) return String(e);
		const n = [];
		let r = e;
		for (; r > 0;) n.push(r % 1e4), r = Math.floor(r / 1e4);
		const o = [
			"",
			t.tenThousand,
			t.hundredMillion
		];
		let i = "", a = !1;
		for (let s = n.length - 1; s >= 0; s -= 1) {
			const e = n[s];
			if (0 === e) {
				i && (a = !0);
				continue;
			}
			i && (a || e < 1e3) && (i += t.zero);
			let r = en(e, t);
			e >= 10 && e < 20 && r.startsWith(`${t.digits[1]}${t.ten}`) && (r = r.slice(t.digits[1].length));
			const l = t.digits[1];
			t.dropLeadingOne && r.startsWith(l) && ("all" === t.dropLeadingOne || r.startsWith(`${l}${t.hundred}`) || r.startsWith(`${l}${t.thousand}`)) && (r.length > l.length || Boolean(o[s])) && (r = r.slice(l.length)), i += r + o[s], a = !1;
		}
		return i;
	}
	function nn(e, t, n) {
		return !Number.isSafeInteger(e) || e < 0 ? String(e) : String(e).replace(/\d/g, (e) => "0" === e ? n : t[Number(e)]);
	}
	const rn = Array.from("๐๑๒๓๔๕๖๗๘๙"), on = Array.from("กขคฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ"), an = [
		"ศูนย์",
		"หนึ่ง",
		"สอง",
		"สาม",
		"สี่",
		"ห้า",
		"หก",
		"เจ็ด",
		"แปด",
		"เก้า"
	];
	function sn(e) {
		if (!Number.isSafeInteger(e) || e < 0 || e >= 1e9) return String(e);
		if (0 === e) return an[0];
		if (e >= 1e6) {
			const t = e % 1e6;
			return `${sn(Math.floor(e / 1e6))}ล้าน${t > 0 ? sn(t) : ""}`;
		}
		const t = [
			"",
			"สิบ",
			"ร้อย",
			"พัน",
			"หมื่น",
			"แสน"
		], n = String(e);
		let r = "";
		for (let o = 0; o < n.length; o += 1) {
			const e = Number(n[o]);
			if (0 === e) continue;
			const i = n.length - 1 - o;
			r += 0 === i ? 1 === e && n.length > 1 ? "เอ็ด" : an[e] : 1 === i ? 1 === e ? "สิบ" : 2 === e ? "ยี่สิบ" : `${an[e]}สิบ` : `${an[e]}${t[i]}`;
		}
		return r;
	}
	const ln = [
		"không",
		"một",
		"hai",
		"ba",
		"bốn",
		"năm",
		"sáu",
		"bảy",
		"tám",
		"chín"
	];
	function cn(e) {
		if (e < 10) return ln[e];
		const t = Math.floor(e / 10), n = e % 10, r = 1 === t ? "mười" : `${ln[t]} mươi`;
		return 0 === n ? r : 1 === n ? `${r} mốt` : 4 === n ? `${r} tư` : 5 === n ? `${r} lăm` : `${r} ${ln[n]}`;
	}
	function un(e) {
		if (e < 100) return cn(e);
		const t = Math.floor(e / 100), n = e % 100, r = `${ln[t]} trăm`;
		return 0 === n ? r : n < 10 ? `${r} lẻ ${ln[n]}` : `${r} ${cn(n)}`;
	}
	function dn(e, t, n) {
		return e >= 1 && e <= n ? String.fromCodePoint(t + e - 1) : String(e);
	}
	function pn(e, t, n) {
		const r = Number.isFinite(e) ? Math.floor(e) : Number(e);
		if (!it(t)) return String(r);
		const o = function(e) {
			const t = lt(e), n = st.get(t);
			if (n) return n;
			const r = t.split("-")[0];
			return r && st.has(r) ? st.get(r) : {};
		}(n);
		switch (t) {
			case "none":
			case "bullet": return "";
			case "decimal":
			case "decimalHalfWidth":
			default: return String(r);
			case "decimalZero": return String(r).padStart(2, "0");
			case "decimalFullWidth":
			case "decimalFullWidth2": return String(r).replace(/\d/g, (e) => "０１２３４５６７８９"[Number(e)]);
			case "decimalEnclosedCircle": return dn(r, 9312, 20);
			case "decimalEnclosedCircleChinese":
			case "ideographEnclosedCircle": return dn(r, 12928, 10);
			case "decimalEnclosedFullstop": return dn(r, 9352, 20);
			case "decimalEnclosedParen": return dn(r, 9332, 20);
			case "hex": return r > 0 ? r.toString(16).toUpperCase() : String(r);
			case "lowerRoman": return Dt(r).toLowerCase();
			case "upperRoman": return Dt(r);
			case "lowerLetter": return Lt(r).toLowerCase();
			case "upperLetter": return Lt(r);
			case "ordinal": return o.ordinal?.(r) ?? gt(r);
			case "ordinalText": return o.ordinalText?.(r) ?? String(r);
			case "cardinalText": return o.cardinal?.(r) ?? String(r);
			case "chicago": return o.chicago?.(r) ?? String(r);
			case "ideographDigital": return Gt(r);
			case "ideographTraditional": return r > 0 && r < 10 ? Wt[r] : Gt(r);
			case "ideographLegal": return r > 0 && r < 10 ? Xt[r] : Gt(r);
			case "ideographZodiac":
			case "ideographZodiac2":
			case "ideographZodiac3": return Vt(Ht, r);
			case "aiueo":
			case "aiueoFullWidth": return Vt(Ot, r);
			case "iroha":
			case "irohaFullWidth": return Vt(Ft, r);
			case "chosung": return Vt(Bt, r);
			case "ganada": return Vt(Ut, r);
			case "hebrew1":
			case "hebrew2": return Vt(zt, r);
			case "russianLower": return Vt(jt, r);
			case "russianUpper": return Vt(jt, r).toUpperCase();
			case "koreanDigital": return nn(r, Kt.digits, "영");
			case "koreanDigital2": return nn(r, Yt.digits, "零");
			case "koreanCounting": return tn(r, Kt);
			case "koreanLegal": return function(e) {
				return e <= 0 || e >= 100 ? tn(e, Kt) : `${[
					"",
					"열",
					"스물",
					"서른",
					"마흔",
					"쉰",
					"예순",
					"일흔",
					"여든",
					"아흔"
				][Math.floor(e / 10)]}${[
					"",
					"하나",
					"둘",
					"셋",
					"넷",
					"다섯",
					"여섯",
					"일곱",
					"여덟",
					"아홉"
				][e % 10]}`;
			}(r);
			case "chineseCounting":
			case "chineseCountingThousand": return tn(r, Zt);
			case "taiwaneseCounting":
			case "taiwaneseCountingThousand": return tn(r, Yt);
			case "taiwaneseDigital": return nn(r, Yt.digits, "〇");
			case "japaneseCounting":
			case "japaneseDigitalTenThousand": return tn(r, Jt);
			case "chineseLegalSimplified": return tn(r, Qt);
			case "thaiNumbers": return nn(r, rn, rn[0]);
			case "thaiLetters": return function(e, t) {
				if (t <= 0 || 0 === e.length) return String(t);
				let n = t, r = "";
				for (; n > 0;) r = e[(n - 1) % e.length] + r, n = Math.floor((n - 1) / e.length);
				return r;
			}(on, r);
			case "thaiCounting": return sn(r);
			case "vietnameseCounting": return function(e) {
				if (!Number.isSafeInteger(e) || e < 0 || e >= 1e9) return String(e);
				if (0 === e) return ln[0];
				if (e < 1e3) return un(e);
				const t = [
					"",
					"nghìn",
					"triệu",
					"tỷ"
				], n = [];
				let r = e;
				for (; r > 0;) n.push(r % 1e3), r = Math.floor(r / 1e3);
				const o = [];
				for (let i = n.length - 1; i >= 0; i -= 1) {
					const e = n[i];
					if (0 === e) continue;
					const r = o.length > 0 && e < 100 ? `không trăm ${e < 10 ? `lẻ ${ln[e]}` : cn(e)}` : un(e);
					o.push(`${r}${t[i] ? ` ${t[i]}` : ""}`);
				}
				return o.join(" ");
			}(r);
		}
	}
	function fn(e) {
		return e.ooxmlNumbering;
	}
	function hn(e) {
		const t = Object.fromEntries(Object.entries(de).filter(([t]) => !(t in e)));
		return {
			...e,
			...t
		};
	}
	function mn(e, t, n, r, o, i) {
		const a = ye(t ? {
			width: t.width,
			height: t.height,
			orientation: t.orientation,
			margins: { ...t.margins },
			...t.columns ? { columns: t.columns } : {}
		} : {
			width: ve.width,
			height: ve.height,
			orientation: ve.orientation,
			margins: { ...ve.margins }
		});
		return {
			schemaVersion: 1,
			id: G("document"),
			pageSettings: a,
			sections: n ?? [{
				id: "section:default",
				blocks: e,
				pageSettings: a
			}],
			styles: r ? hn(r) : { ...pe },
			metadata: o ?? { title: "Untitled document" },
			assets: i ?? void 0
		};
	}
	function gn(e) {
		return {
			anchor: e,
			focus: e
		};
	}
	const wn = { supportedNamespaces: /* @__PURE__ */ new Set() };
	function bn(e, ...t) {
		return { supportedNamespaces: /* @__PURE__ */ new Set([...e.supportedNamespaces, ...t]) };
	}
	function vn(e) {
		const t = [];
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			r?.nodeType === r.ELEMENT_NODE && t.push(r);
		}
		return t;
	}
	function yn(e) {
		const t = e.parentNode;
		return 1 === t?.nodeType ? t : null;
	}
	function xn(e, t) {
		let n = e;
		const r = t ? `xmlns:${t}` : "xmlns";
		for (; n;) {
			const e = n.getAttribute(r);
			if (e) return e;
			n = yn(n);
		}
	}
	function kn(e, t) {
		return e.getAttributeNS("http://schemas.openxmlformats.org/markup-compatibility/2006", t) ?? e.getAttribute(`mc:${t}`) ?? void 0;
	}
	function Sn(e, t) {
		const n = [];
		let r = e;
		for (; r;) n.push(r), r = yn(r);
		const o = [];
		for (const i of n.reverse()) {
			const e = kn(i, t);
			if (e) for (const t of e.split(/\s+/).filter(Boolean)) o.push({
				element: i,
				token: t
			});
		}
		return o;
	}
	function Nn(e, t) {
		const n = t.indexOf(":");
		if (n < 1 || n === t.length - 1) return;
		const r = t.slice(0, n), o = t.slice(n + 1), i = xn(e, r);
		return i ? `${i}\0${o}` : void 0;
	}
	function En(e, t) {
		const n = e.getAttribute("Requires")?.trim();
		return !!n && n.split(/\s+/).every((n) => {
			const r = xn(e, n);
			return Boolean(r && t.supportedNamespaces.has(r));
		});
	}
	function In(e, t) {
		let n;
		for (const r of vn(e)) if ("http://schemas.openxmlformats.org/markup-compatibility/2006" === r.namespaceURI) {
			if ("Choice" === r.localName && En(r, t)) return r;
			"Fallback" === r.localName && (n = r);
		}
		return n;
	}
	function Tn(e, t = wn) {
		const n = [], r = function(e) {
			const t = /* @__PURE__ */ new Set();
			for (const n of Sn(e, "Ignorable")) {
				const e = xn(n.element, n.token);
				e && t.add(e);
			}
			return t;
		}(e), o = function(e) {
			const t = /* @__PURE__ */ new Set();
			for (const n of Sn(e, "ProcessContent")) {
				const e = Nn(n.element, n.token);
				e && t.add(e);
			}
			return t;
		}(e);
		for (const i of vn(e)) {
			if ("http://schemas.openxmlformats.org/markup-compatibility/2006" === i.namespaceURI && "AlternateContent" === i.localName) {
				const e = In(i, t);
				e && n.push(...Tn(e, t));
				continue;
			}
			const e = i.namespaceURI ?? "";
			if (r.has(e) && !t.supportedNamespaces.has(e)) {
				const r = `${e}\0${i.localName ?? i.tagName}`;
				o.has(r) && n.push(...Tn(i, t));
				continue;
			}
			n.push(i);
		}
		return n;
	}
	const Cn = "http://schemas.openxmlformats.org/wordprocessingml/2006/main", $n = "http://schemas.openxmlformats.org/drawingml/2006/main", An = "http://schemas.microsoft.com/office/word/2010/wordml", _n = bn(wn, An), Pn = bn(wn, "http://schemas.microsoft.com/office/word/2012/wordml");
	function Rn(e, t, n) {
		return e ? Tn(e).filter((e) => e.namespaceURI === t && e.localName === n) : [];
	}
	const Mn = [
		"lrTb",
		"tbRl",
		"btLr",
		"lrTbV",
		"tbRlV"
	];
	function Dn(e) {
		return Mn.includes(e) ? e : void 0;
	}
	function Ln(e, t, n) {
		return Rn(e, t, n)[0] ?? null;
	}
	function On(e, t) {
		return e ? Tn(e, _n).find((e) => "http://schemas.microsoft.com/office/word/2010/wordml" === e.namespaceURI && e.localName === t) ?? null : null;
	}
	function Fn(e, t) {
		return e ? Tn(e, Pn).find((e) => "http://schemas.microsoft.com/office/word/2012/wordml" === e.namespaceURI && e.localName === t) ?? null : null;
	}
	function Bn(e, t) {
		return e ? e.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", t) ?? e.getAttributeNS("http://schemas.microsoft.com/office/word/2010/wordml", t) ?? e.getAttributeNS("http://schemas.microsoft.com/office/word/2012/wordml", t) ?? e.getAttribute(`w:${t}`) ?? e.getAttribute(`w14:${t}`) ?? e.getAttribute(`w15:${t}`) ?? e.getAttribute(t) : null;
	}
	function Un(e, t) {
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			if (1 === r?.nodeType) {
				const e = r;
				if (e.localName === t) return e;
				const n = Un(e, t);
				if (n) return n;
			}
		}
		return null;
	}
	function zn(e) {
		const t = {}, n = e.attributes;
		for (let r = 0; r < n.length; r += 1) {
			const e = n[r];
			if (!e) continue;
			const o = e.namespaceURI;
			if (!o || "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === o || "http://schemas.openxmlformats.org/markup-compatibility/2006" === o) continue;
			if ("xmlns" === e.prefix || "xmlns" === e.localName) continue;
			const i = e.localName ?? e.name;
			if (!i) continue;
			t[e.prefix ? `${e.prefix}:${i}` : i] = e.value;
		}
		return Object.keys(t).length > 0 ? t : void 0;
	}
	function jn(e) {
		return "1" === e || "true" === e || "on" === e;
	}
	function Hn(e, t) {
		const n = Ln(e, Cn, t);
		if (!n) return;
		const r = Bn(n, "val");
		return null == r || "0" !== r && "false" !== r && "off" !== r && jn(r);
	}
	function qn(e, t) {
		return Bn(Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", t), "val") ?? void 0;
	}
	async function Wn(e, t) {
		t > 0 && t % e === 0 && await new Promise((e) => setTimeout(e, 0));
	}
	const Xn = {
		png: "image/png",
		jpg: "image/jpeg",
		jpeg: "image/jpeg",
		gif: "image/gif",
		bmp: "image/bmp",
		tif: "image/tiff",
		tiff: "image/tiff",
		svg: "image/svg+xml",
		emf: "image/x-emf",
		wmf: "image/x-wmf"
	}, Vn = {
		"image/png": "png",
		"image/jpeg": "jpg",
		"image/gif": "gif",
		"image/bmp": "bmp",
		"image/tiff": "tif",
		"image/svg+xml": "svg",
		"image/x-emf": "emf",
		"image/x-wmf": "wmf"
	};
	function Gn(e) {
		return Vn[e.toLowerCase()] ?? null;
	}
	async function Zn(e, t, n) {
		let r = n;
		r.startsWith("/") && (r = r.slice(1)), r.startsWith("word/") || (r = "word/" + n);
		const o = e.file(r), i = function(e) {
			const t = e.split(".").pop()?.toLowerCase();
			return t ? Xn[t] ?? null : null;
		}(n) ?? "image/png", a = await o?.async("base64");
		if (a) return function(e, t, n) {
			const r = e.byPath.get(t);
			if (r) return `${ge}${r}`;
			const o = `img-${e.nextId}`;
			return e.nextId += 1, e.assets[o] = {
				id: o,
				url: n
			}, e.byPath.set(t, o), `${ge}${o}`;
		}(t, r, `data:${i};base64,${a}`);
	}
	const Yn = "http://schemas.openxmlformats.org/wordprocessingml/2006/main", Jn = "urn:schemas-microsoft-com:vml";
	function Qn(e, t, n) {
		return e ? Array.from(e.getElementsByTagNameNS(t, n)) : [];
	}
	function Kn(e, t, n) {
		return Qn(e, t, n)[0] ?? null;
	}
	function er(e, t) {
		if (e) for (let n = 0; n < e.attributes.length; n += 1) {
			const r = e.attributes.item(n);
			if (r?.localName === t) return r.value;
		}
	}
	function tr(e) {
		const t = er(e, "style") ?? "", n = /(?:^|;)\s*width\s*:\s*([\d.]+)\s*px/i.exec(t)?.[1], r = /(?:^|;)\s*height\s*:\s*([\d.]+)\s*px/i.exec(t)?.[1];
		return {
			...n && Number.isFinite(Number(n)) ? { widthPx: Number(n) } : {},
			...r && Number.isFinite(Number(r)) ? { heightPx: Number(r) } : {}
		};
	}
	function nr(e) {
		const t = Kn(e, "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", "extent"), n = Number(er(t, "cx")), r = Number(er(t, "cy"));
		return {
			...Number.isFinite(n) && n > 0 ? { widthPx: n / 9525 } : {},
			...Number.isFinite(r) && r > 0 ? { heightPx: r / 9525 } : {}
		};
	}
	function rr(e, t) {
		return {
			numPicBulletId: e.numPicBulletId,
			src: t,
			...e.widthPx ? { widthPx: e.widthPx } : {},
			...e.heightPx ? { heightPx: e.heightPx } : {},
			...e.altText ? { altText: e.altText } : {}
		};
	}
	function or(e) {
		const t = /* @__PURE__ */ new Map();
		if (!e) return t;
		const n = new b.DOMParser().parseFromString(e, "application/xml").documentElement?.childNodes;
		if (!n) return t;
		for (let r = 0; r < n.length; r += 1) {
			const e = n[r];
			if (1 === e?.nodeType) {
				const n = e;
				if ("Relationship" === n.localName) {
					const e = n.getAttribute("Id"), r = n.getAttribute("Target");
					e && r && t.set(e, r);
				}
			}
		}
		return t;
	}
	async function ir(e, t) {
		const n = t.lastIndexOf("/"), r = n >= 0 ? t.slice(0, n) : "", o = n >= 0 ? t.slice(n + 1) : t, i = r ? `${r}/_rels/${o}.rels` : `_rels/${o}.rels`;
		return or(await e.file(i)?.async("string"));
	}
	const ar = (e) => Ln(e, "http://schemas.openxmlformats.org/drawingml/2006/main", "latin")?.getAttribute("typeface")?.trim() || void 0, sr = (e) => Ln(e, "http://schemas.openxmlformats.org/drawingml/2006/main", "cs")?.getAttribute("typeface")?.trim() || ar(e), lr = (e) => Ln(e, "http://schemas.openxmlformats.org/drawingml/2006/main", "ea")?.getAttribute("typeface")?.trim() || ar(e);
	function cr(e, t) {
		const n = 10 ** t;
		return Math.round(e * n) / n;
	}
	function ur(e, t) {
		const n = e ? Number(e) : NaN;
		return Number.isFinite(n) ? Math.round(n / ie * 96) : t;
	}
	function dr(e, t) {
		const n = e ? Number(e) : NaN;
		return Number.isFinite(n) ? cr(n / ie * 96, 4) : t;
	}
	function pr(e) {
		const t = e ? Number(e) : NaN;
		if (Number.isFinite(t)) return cr(t / 20, 4);
	}
	function fr(e) {
		const t = e?.trim();
		if (t && "auto" !== t && "none" !== t) return t.startsWith("#") ? t : `#${t.toUpperCase()}`;
	}
	const hr = [
		"dk1",
		"lt1",
		"dk2",
		"lt2",
		"accent1",
		"accent2",
		"accent3",
		"accent4",
		"accent5",
		"accent6",
		"hlink",
		"folHlink"
	];
	function mr(e) {
		const t = Ln(e, $n, "srgbClr");
		if (t) return fr(Bn(t, "val"));
		const n = Ln(e, $n, "sysClr");
		return n ? fr(Bn(n, "lastClr")) : void 0;
	}
	function gr(e) {
		if (!e) return;
		const t = Number.parseInt(e, 16);
		return Number.isFinite(t) ? t / 255 : void 0;
	}
	function wr(e, t, n) {
		const r = (e) => function(e) {
			return Math.min(255, Math.max(0, Math.round(e)));
		}(e).toString(16).padStart(2, "0").toUpperCase();
		return `#${r(e)}${r(t)}${r(n)}`;
	}
	function br(e, t) {
		const n = Bn(e, "themeColor");
		if (!n) return;
		const r = function(e) {
			switch (e) {
				case "dark1":
				case "text1": return "dk1";
				case "light1":
				case "background1": return "lt1";
				case "dark2":
				case "text2": return "dk2";
				case "light2":
				case "background2": return "lt2";
				case "accent1":
				case "accent2":
				case "accent3":
				case "accent4":
				case "accent5":
				case "accent6": return e;
				case "hyperlink": return "hlink";
				case "followedHyperlink": return "folHlink";
				default: return;
			}
		}(n), o = r ? t[r] : void 0;
		if (!o) return;
		let i = Number.parseInt(o.slice(1, 3), 16), a = Number.parseInt(o.slice(3, 5), 16), s = Number.parseInt(o.slice(5, 7), 16);
		const l = gr(Bn(e, "themeShade"));
		void 0 !== l && (i *= l, a *= l, s *= l);
		const c = gr(Bn(e, "themeTint"));
		if (void 0 !== c) {
			const e = 255 * (1 - c);
			i = i * c + e, a = a * c + e, s = s * c + e;
		}
		return wr(i, a, s);
	}
	function vr(e) {
		if (!e) return {
			fonts: {},
			colors: {}
		};
		const t = new b.DOMParser().parseFromString(e, "application/xml").documentElement, n = t ? Rn(t, "http://schemas.openxmlformats.org/drawingml/2006/main", "themeElements")[0] ?? null : null, r = function(e) {
			const t = Ln(e, $n, "fontScheme"), n = Ln(t, $n, "majorFont"), r = Ln(t, $n, "minorFont");
			return {
				majorHAnsi: ar(n),
				minorHAnsi: ar(r),
				majorEastAsia: lr(n),
				minorEastAsia: lr(r),
				majorBidi: sr(n),
				minorBidi: sr(r)
			};
		}(n), o = function(e) {
			const t = Ln(e, $n, "clrScheme");
			if (!t) return {};
			const n = {};
			for (const r of hr) {
				const e = mr(Ln(t, $n, r));
				e && (n[r] = e);
			}
			return n;
		}(n), i = n ? Rn(n, $n, "fmtScheme")[0] : void 0;
		return {
			fonts: r,
			colors: o,
			data: {
				name: t?.getAttribute("name") || void 0,
				colors: { ...o },
				fonts: {
					major: Object.fromEntries(Object.entries(r).filter(([e]) => e.startsWith("major"))),
					minor: Object.fromEntries(Object.entries(r).filter(([e]) => e.startsWith("minor")))
				},
				effectsXml: i ? Array.from(i.childNodes).map((e) => new b.XMLSerializer().serializeToString(e)).join("") : void 0,
				sourceXml: e
			}
		};
	}
	const yr = {
		decimal: "decimal",
		lowerRoman: "lowerRoman",
		upperRoman: "upperRoman",
		lowerLetter: "lowerLetter",
		upperLetter: "upperLetter",
		symbol: "symbol"
	}, xr = {
		continuous: "continuous",
		eachSect: "eachSection"
	};
	function kr(e) {
		if (!e) return;
		const t = {}, n = Bn(Ln(e, Cn, "numFmt"), "val");
		n && yr[n] && (t.numberFormat = yr[n]);
		const r = Number.parseInt(Bn(Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "numStart"), "val") ?? "", 10);
		Number.isFinite(r) && r > 0 && (t.startAt = r);
		const o = Bn(Ln(e, Cn, "numRestart"), "val");
		return o && xr[o] && (t.restart = xr[o]), Object.keys(t).length > 0 ? t : void 0;
	}
	const Sr = {
		aliceblue: "F0F8FF",
		antiquewhite: "FAEBD7",
		aqua: "00FFFF",
		aquamarine: "7FFFD4",
		azure: "F0FFFF",
		beige: "F5F5DC",
		bisque: "FFE4C4",
		black: "000000",
		blanchedalmond: "FFEBCD",
		blue: "0000FF",
		blueviolet: "8A2BE2",
		brown: "A52A2A",
		burlywood: "DEB887",
		cadetblue: "5F9EA0",
		chartreuse: "7FFF00",
		chocolate: "D2691E",
		coral: "FF7F50",
		cornflowerblue: "6495ED",
		cornsilk: "FFF8DC",
		crimson: "DC143C",
		cyan: "00FFFF",
		darkblue: "00008B",
		darkcyan: "008B8B",
		darkgoldenrod: "B8860B",
		darkgray: "A9A9A9",
		darkgreen: "006400",
		darkgrey: "A9A9A9",
		darkkhaki: "BDB76B",
		darkmagenta: "8B008B",
		darkolivegreen: "556B2F",
		darkorange: "FF8C00",
		darkorchid: "9932CC",
		darkred: "8B0000",
		darksalmon: "E9967A",
		darkseagreen: "8FBC8F",
		darkslateblue: "483D8B",
		darkslategray: "2F4F4F",
		darkslategrey: "2F4F4F",
		darkturquoise: "00CED1",
		darkviolet: "9400D3",
		deeppink: "FF1493",
		deepskyblue: "00BFFF",
		dimgray: "696969",
		dimgrey: "696969",
		dodgerblue: "1E90FF",
		firebrick: "B22222",
		floralwhite: "FFFAF0",
		forestgreen: "228B22",
		fuchsia: "FF00FF",
		gainsboro: "DCDCDC",
		ghostwhite: "F8F8FF",
		gold: "FFD700",
		goldenrod: "DAA520",
		gray: "808080",
		green: "008000",
		greenyellow: "ADFF2F",
		grey: "808080",
		honeydew: "F0FFF0",
		hotpink: "FF69B4",
		indianred: "CD5C5C",
		indigo: "4B0082",
		ivory: "FFFFF0",
		khaki: "F0E68C",
		lavender: "E6E6FA",
		lavenderblush: "FFF0F5",
		lawngreen: "7CFC00",
		lemonchiffon: "FFFACD",
		lightblue: "ADD8E6",
		lightcoral: "F08080",
		lightcyan: "E0FFFF",
		lightgoldenrodyellow: "FAFAD2",
		lightgray: "D3D3D3",
		lightgreen: "90EE90",
		lightgrey: "D3D3D3",
		lightpink: "FFB6C1",
		lightsalmon: "FFA07A",
		lightseagreen: "20B2AA",
		lightskyblue: "87CEFA",
		lightslategray: "778899",
		lightslategrey: "778899",
		lightsteelblue: "B0C4DE",
		lightyellow: "FFFFE0",
		lime: "00FF00",
		limegreen: "32CD32",
		linen: "FAF0E6",
		magenta: "FF00FF",
		maroon: "800000",
		mediumaquamarine: "66CDAA",
		mediumblue: "0000CD",
		mediumorchid: "BA55D3",
		mediumpurple: "9370DB",
		mediumseagreen: "3CB371",
		mediumslateblue: "7B68EE",
		mediumspringgreen: "00FA9A",
		mediumturquoise: "48D1CC",
		mediumvioletred: "C71585",
		midnightblue: "191970",
		mintcream: "F5FFFA",
		mistyrose: "FFE4E1",
		moccasin: "FFE4B5",
		navajowhite: "FFDEAD",
		navy: "000080",
		oldlace: "FDF5E6",
		olive: "808000",
		olivedrab: "6B8E23",
		orange: "FFA500",
		orangered: "FF4500",
		orchid: "DA70D6",
		palegoldenrod: "EEE8AA",
		palegreen: "98FB98",
		paleturquoise: "AFEEEE",
		palevioletred: "DB7093",
		papayawhip: "FFEFD5",
		peachpuff: "FFDAB9",
		peru: "CD853F",
		pink: "FFC0CB",
		plum: "DDA0DD",
		powderblue: "B0E0E6",
		purple: "800080",
		rebeccapurple: "663399",
		red: "FF0000",
		rosybrown: "BC8F8F",
		royalblue: "4169E1",
		saddlebrown: "8B4513",
		salmon: "FA8072",
		sandybrown: "F4A460",
		seagreen: "2E8B57",
		seashell: "FFF5EE",
		sienna: "A0522D",
		silver: "C0C0C0",
		skyblue: "87CEEB",
		slateblue: "6A5ACD",
		slategray: "708090",
		slategrey: "708090",
		snow: "FFFAFA",
		springgreen: "00FF7F",
		steelblue: "4682B4",
		tan: "D2B48C",
		teal: "008080",
		thistle: "D8BFD8",
		tomato: "FF6347",
		turquoise: "40E0D0",
		violet: "EE82EE",
		wheat: "F5DEB3",
		white: "FFFFFF",
		whitesmoke: "F5F5F5",
		yellow: "FFFF00",
		yellowgreen: "9ACD32"
	}, Nr = /^[0-9a-fA-F]{6}$/;
	function Er(e) {
		return e.trim().replace(/^#/, "");
	}
	function Ir(e) {
		if (!e) return null;
		const t = Er(e);
		return Nr.test(t) ? t.toUpperCase() : null;
	}
	function Tr(e) {
		const t = Ir(e);
		if (t) return t;
		const n = e?.trim();
		if (!n) return null;
		const r = n.toLowerCase();
		if (Object.hasOwn(Sr, r)) return Sr[r];
		const o = n.match(/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i)?.[1];
		if (o) {
			const e = o.length <= 4 ? [...o].map((e) => e + e).join("") : o;
			return 8 === e.length && "ff" !== e.slice(6).toLowerCase() ? null : e.slice(0, 6).toUpperCase();
		}
		const i = n.match(/^rgba?\((.*)\)$/i)?.[1];
		if (!i) return null;
		let a, s;
		if (i.includes(",")) {
			const e = i.split(",").map((e) => e.trim());
			if (3 !== e.length && 4 !== e.length) return null;
			if (a = e.slice(0, 3), !a.every((e) => e.endsWith("%") === a[0].endsWith("%"))) return null;
			s = e[3];
		} else {
			const e = i.split("/");
			if (e.length > 2) return null;
			a = e[0].trim().split(/\s+/), s = e[1]?.trim();
		}
		const l = (e) => {
			const t = e.endsWith("%") ? e.slice(0, -1) : e;
			if (!/^[+-]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?$/i.test(t)) return null;
			const n = Number(t);
			return Number.isFinite(n) ? n : null;
		};
		if (void 0 !== s) {
			const e = l(s);
			if (null === e || e / (s.endsWith("%") ? 100 : 1) < 1) return null;
		}
		if (3 !== a.length) return null;
		const c = a.map((e) => {
			const t = l(e);
			return null === t ? null : t * (e.endsWith("%") ? 2.55 : 1);
		});
		return c.some((e) => null === e) ? null : function(e, t, n) {
			const r = (e) => Math.max(0, Math.min(255, Math.round(e))).toString(16).padStart(2, "0");
			return `#${r(e)}${r(t)}${r(n)}`;
		}(c[0], c[1], c[2]).slice(1).toUpperCase();
	}
	const Cr = "http://schemas.openxmlformats.org/wordprocessingml/2006/main", $r = "http://schemas.openxmlformats.org/package/2006/relationships", Ar = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", _r = "http://schemas.microsoft.com/office/word/2010/wordml";
	function Pr(e) {
		return e.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
	}
	function Rr(e, t) {
		return Number.isFinite(e) ? Math.max(0, Math.round(e / 96 * ie)) : t;
	}
	function Mr(e) {
		return null != e && Number.isFinite(e) ? Math.round(e / 96 * ie) : null;
	}
	function Dr(e) {
		return null != e && Number.isFinite(e) ? Math.max(0, Math.round(20 * e)) : null;
	}
	function Lr(e, t = "000000") {
		return Tr(e) ?? t;
	}
	function Or(e) {
		return `<w:shd w:val="clear" w:color="auto" w:fill="${Lr(e, "FFFFFF")}"/>`;
	}
	function Fr(e) {
		return e.length > 0 && e.length <= 128 && /^[\p{L}][\p{L}\p{N}_ .-]*$/u.test(e);
	}
	function Br(e) {
		return e.length <= 4096 && !function(e) {
			for (let t = 0; t < e.length; t += 1) {
				const n = e.charCodeAt(t);
				if (n <= 31 && 9 !== n && 10 !== n && 13 !== n) return !0;
			}
			return !1;
		}(e);
	}
	function Ur(e, t, n) {
		const r = [];
		for (let o = 0; o < e.childNodes.length; o++) {
			const i = e.childNodes[o];
			if (1 === i?.nodeType) {
				const e = i;
				e.namespaceURI === t && e.localName === n && r.push(e);
			}
		}
		return r;
	}
	function zr(e, t) {
		if (!e || !Fr(t)) return;
		const n = t.toLowerCase();
		let r;
		for (const [o, i] of Object.entries(e)) if (o.toLowerCase() === n) {
			if (void 0 !== r || "string" != typeof i || !Br(i)) return;
			r = i;
		}
		return r;
	}
	function jr(e) {
		if (!e) return;
		const t = Bn(e, "id"), n = Bn(e, "author"), r = Bn(e, "date");
		if (!t || !n || !r) return;
		const o = Date.parse(r);
		return Number.isFinite(o) ? {
			id: t,
			author: n,
			date: o
		} : void 0;
	}
	function Hr(e) {
		return null == e || "1" === e || "true" === e || "on" === e;
	}
	function qr(e) {
		const t = Bn(e, "val");
		if (null == t) return;
		const n = Number.parseInt(t, 10);
		return Number.isFinite(n) ? n : void 0;
	}
	function Wr(e, t) {
		if (!e || !/^\d+$/.test(e)) return;
		const n = Number.parseInt(e, 10);
		return Number.isSafeInteger(n) && n >= t ? n : void 0;
	}
	function Xr(e) {
		const t = {}, n = Bn(Ln(e, Cn, "numFmt"), "val");
		n && (t.kind = "bullet" === n ? "bullet" : "ordered", t.format = function(e) {
			const t = at(e);
			return "decimal" === t || "enclosedDecimal" === t || "alphabetic" === t || "roman" === t || "hex" === t || "ideographic" === t || "alphabeticSequence" === t || "countingSystem" === t || "counterless" === t;
		}(n) || function(e) {
			const t = at(e);
			return "ordinalText" === t || "cardinalText" === t || "chicago" === t;
		}(n) ? n : void 0, t.rawFormat = n);
		const r = Bn(Ln(e, Cn, "suff"), "val");
		"tab" !== r && "space" !== r && "nothing" !== r || (t.suffix = r);
		const o = qr(Ln(e, Cn, "start"));
		void 0 !== o && (t.startAt = o);
		const i = Ln(e, Cn, "lvlText");
		t.levelText = Bn(i, "val") ?? void 0;
		const a = Bn(i, "null");
		null != a && Hr(a) && (t.nullText = !0);
		const s = Bn(Ln(e, Cn, "lvlJc"), "val");
		"left" !== s && "center" !== s && "right" !== s || (t.alignment = s);
		const l = Ln(e, Cn, "isLgl");
		l && (t.legal = Hr(Bn(l, "val")));
		const c = qr(Ln(e, Cn, "lvlRestart"));
		void 0 !== c && (t.restartAfterLevel = c), t.paragraphStyleId = Bn(Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "pStyle"), "val") ?? void 0, t.levelPictureId = Bn(Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "lvlPicBulletId"), "val") ?? void 0, "bullet" === t.kind && t.levelText && (t.bulletGlyph = t.levelText);
		const d = Ln(Ln(e, Cn, "rPr"), Cn, "rFonts");
		t.bulletFont = Bn(d, "ascii") ?? Bn(d, "hAnsi") ?? void 0;
		const f = Ln(Ln(e, Cn, "pPr"), Cn, "ind");
		if (f) {
			const e = Bn(f, "left") ?? Bn(f, "start"), n = Bn(f, "hanging"), r = null != e ? ur(e, 0) : void 0, o = null != n ? ur(n, 0) : void 0;
			void 0 === r && void 0 === o || (t.indent = {
				left: r,
				hanging: o
			});
		}
		if (!t.indent) {
			const r = Bn(Ln(Ln(e, Cn, "legacy"), Cn, "legacyIndent"), "val");
			null != r && (t.indent = { left: ur(r, 0) });
		}
		return t;
	}
	function Vr(e) {
		let t, n = Number.POSITIVE_INFINITY;
		for (const r of e) {
			const e = Number.parseInt(r, 10), o = Number.isFinite(e) ? e : Number.MAX_SAFE_INTEGER;
			(void 0 === t || o < n) && (t = r, n = o);
		}
		return t;
	}
	function Gr(e, t) {
		const n = {
			abstractLevels: /* @__PURE__ */ new Map(),
			numOverrideLevels: /* @__PURE__ */ new Map(),
			numStartOverrides: /* @__PURE__ */ new Map(),
			numToAbstractId: /* @__PURE__ */ new Map(),
			abstractStyleLinks: /* @__PURE__ */ new Map(),
			abstractAliases: /* @__PURE__ */ new Map(),
			styleNumbering: /* @__PURE__ */ new Map(),
			abstractMultiLevelType: /* @__PURE__ */ new Map(),
			parsedPictureBullets: /* @__PURE__ */ new Map(),
			pictureBullets: /* @__PURE__ */ new Map(),
			seenInstances: /* @__PURE__ */ new Set()
		};
		if (!e) return n;
		const r = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
		if (!r) return n;
		for (const [s, l] of function(e) {
			const t = /* @__PURE__ */ new Map();
			for (const n of Qn(e, Yn, "numPicBullet")) {
				const e = er(n, "numPicBulletId");
				if (!e) continue;
				const r = Kn(n, Yn, "pict"), o = Kn(n, Yn, "drawing"), i = er(Kn(r, Jn, "imagedata"), "id") ?? er(Kn(o, "http://schemas.openxmlformats.org/drawingml/2006/main", "blip"), "embed");
				if (!i) continue;
				const a = Kn(r, Jn, "shape"), s = er(a, "alt");
				t.set(e, {
					numPicBulletId: e,
					relationshipId: i,
					...tr(a),
					...nr(o),
					...s ? { altText: s } : {}
				});
			}
			return t;
		}(r)) n.parsedPictureBullets.set(s, l);
		for (const s of Array.from(r.getElementsByTagNameNS(Cn, "abstractNum"))) {
			const e = Bn(s, "abstractNumId");
			if (!e) continue;
			const t = Bn(Ln(s, Cn, "multiLevelType"), "val");
			"singleLevel" !== t && "multilevel" !== t && "hybridMultilevel" !== t || n.abstractMultiLevelType.set(e, t);
			const r = Bn(Ln(s, Cn, "numStyleLink"), "val"), o = Bn(Ln(s, Cn, "styleLink"), "val");
			(r || o) && n.abstractStyleLinks.set(e, {
				...r ? { numStyleLink: r } : {},
				...o ? { styleLink: o } : {}
			});
			for (const i of Rn(s, Cn, "lvl")) {
				const t = Bn(i, "ilvl") ?? "0";
				n.abstractLevels.set(`${e}:${t}`, Xr(i));
			}
		}
		for (const s of Array.from(r.getElementsByTagNameNS(Cn, "num"))) {
			const e = Bn(s, "numId"), t = Bn(Ln(s, Cn, "abstractNumId"), "val");
			if (e && t) {
				n.numToAbstractId.set(e, t);
				for (const t of Rn(s, Cn, "lvlOverride")) {
					const r = Bn(t, "ilvl") ?? "0", o = Ln(t, Cn, "lvl");
					o && n.numOverrideLevels.set(`${e}:${r}`, Xr(o));
					const i = qr(Ln(t, Cn, "startOverride"));
					void 0 !== i && n.numStartOverrides.set(`${e}:${r}`, i);
				}
			}
		}
		const o = function(e) {
			const t = /* @__PURE__ */ new Map();
			if (!e) return t;
			const n = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
			if (!n) return t;
			for (const r of Rn(n, Cn, "style")) {
				const e = Bn(r, "styleId");
				if (!e) continue;
				const n = Ln(Ln(r, Cn, "pPr"), Cn, "numPr"), o = Bn(Ln(n, Cn, "numId"), "val");
				if (!o) continue;
				const i = Bn(Ln(n, Cn, "ilvl"), "val"), a = i ? Number.parseInt(i, 10) : 0;
				t.set(e, {
					numId: o,
					ilvl: Number.isFinite(a) ? Math.max(0, a) : 0
				});
			}
			return t;
		}(t), i = /* @__PURE__ */ new Map();
		for (const [s, l] of n.numToAbstractId) {
			const e = i.get(l) ?? [];
			e.push(s), i.set(l, e);
		}
		for (const [s, l] of n.abstractStyleLinks) {
			if (!l.numStyleLink) continue;
			const e = o.get(l.numStyleLink), t = e ? n.numToAbstractId.get(e.numId) : void 0;
			t && t !== s && n.abstractAliases.set(s, t);
		}
		for (const s of n.abstractAliases.keys()) {
			let e = n.abstractAliases.get(s);
			const t = /* @__PURE__ */ new Set([s]);
			for (; e && n.abstractAliases.has(e) && !t.has(e);) t.add(e), e = n.abstractAliases.get(e);
			e && !t.has(e) && n.abstractAliases.set(s, e);
		}
		const a = (e) => n.abstractAliases.get(e) ?? e;
		for (const [s, l] of n.abstractLevels) {
			const e = s.lastIndexOf(":");
			if (e <= 0) continue;
			const t = s.slice(0, e), r = s.slice(e + 1), o = l.paragraphStyleId;
			if (!o || n.styleNumbering.has(o)) continue;
			const c = Vr(i.get(a(t)) ?? []);
			if (!c) continue;
			const u = Number.parseInt(r, 10);
			n.styleNumbering.set(o, {
				numId: c,
				ilvl: Number.isFinite(u) ? Math.max(0, u) : 0
			});
		}
		for (const [s, l] of n.abstractStyleLinks) {
			if (!l.styleLink || n.styleNumbering.has(l.styleLink)) continue;
			const e = Vr(i.get(a(s)) ?? []);
			e && n.styleNumbering.set(l.styleLink, {
				numId: e,
				ilvl: 0
			});
		}
		return n;
	}
	function Zr(e, t) {
		return e.abstractAliases.get(t) ?? t;
	}
	function Yr(e, t, n) {
		const r = e.numToAbstractId.get(t), o = r ? Zr(e, r) : void 0, i = o ? e.abstractLevels.get(`${o}:${n}`) : void 0;
		return e.numOverrideLevels.get(`${t}:${n}`) ?? i ?? {};
	}
	function Jr(e, t, n, r) {
		const o = n.numToAbstractId.get(e), i = o ? Zr(n, o) : void 0, a = i ? n.abstractMultiLevelType.get(i) : void 0;
		"singleLevel" === a && (t = 0);
		const s = Yr(n, e, t), l = [];
		for (let v = 0; v <= t; v += 1) l[v] = Yr(n, e, v).format ?? "decimal";
		const c = `${e}:${t}`, u = !n.seenInstances.has(c);
		!1 !== r.trackInstance && n.seenInstances.add(c);
		const d = u ? n.numStartOverrides.get(c) ?? s.startAt : void 0, p = i ? n.abstractLevels.get(`${i}:${t}`)?.levelPictureId : void 0, f = s.levelPictureId ?? p, h = f ? n.pictureBullets.get(f) : void 0, m = {
			kind: h ? "bullet" : s.kind ?? "ordered",
			level: t,
			instanceId: e,
			suffix: s.suffix ?? "tab",
			...s.format ? { format: s.format } : {},
			...l.length ? { levelFormats: l } : {},
			...s.levelText ? { levelText: s.levelText } : {},
			...s.nullText ? { nullText: !0 } : {},
			...s.alignment ? { alignment: s.alignment } : {},
			...void 0 !== s.legal ? { legal: s.legal } : {},
			...void 0 !== d && 1 !== d ? { startAt: d } : {},
			...s.bulletGlyph ? { bulletGlyph: s.bulletGlyph } : {},
			...s.bulletFont ? { bulletFont: s.bulletFont } : {},
			...h ? { bulletPicture: h } : {}
		}, g = Wr(e, 1), w = Wr(n.numToAbstractId.get(e), 0), b = o ? n.abstractStyleLinks.get(o) : void 0;
		return (void 0 !== g || void 0 !== w || s.rawFormat || void 0 !== s.restartAfterLevel || s.paragraphStyleId || b || a) && function(e, t) {
			e.ooxmlNumbering = {
				...t,
				importedFormat: e.format,
				importedKind: e.kind
			};
		}(m, {
			...void 0 !== g ? { sourceNumId: g } : {},
			...void 0 !== w ? { sourceAbstractNumId: w } : {},
			...s.rawFormat ? { format: s.rawFormat } : {},
			...void 0 !== s.restartAfterLevel ? { restartAfterLevel: s.restartAfterLevel } : {},
			...s.paragraphStyleId ? { paragraphStyleId: s.paragraphStyleId } : {},
			...b?.numStyleLink ? { numStyleLink: b.numStyleLink } : {},
			...b?.styleLink ? { styleLink: b.styleLink } : {},
			...a ? { multiLevelType: a } : {}
		}), {
			list: m,
			indent: s.indent
		};
	}
	function Qr(e, t) {
		const n = t.styleNumbering.get(e);
		if (n) return Jr(n.numId, n.ilvl, t, { trackInstance: !1 });
	}
	function Kr(e, t, n = {}) {
		if (!e) return;
		const r = Ln(e, Cn, "numPr");
		let o, i = "0";
		if (r) o = Bn(Ln(r, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "numId"), "val") ?? void 0, i = Bn(Ln(r, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "ilvl"), "val") ?? "0";
		else {
			if (!1 === n.implicitStyleNumbering) return;
			const r = Bn(Ln(e, Cn, "pStyle"), "val"), a = r ? t.styleNumbering.get(r) : void 0;
			if (!a) return;
			o = a.numId, i = String(a.ilvl);
		}
		if (!o) return;
		const a = Number.parseInt(i, 10);
		return Jr(o, Number.isFinite(a) ? Math.max(0, a) : 0, t, n);
	}
	const eo = {
		normal: {
			type: "paragraph",
			names: ["Normal"]
		},
		heading1: {
			type: "paragraph",
			names: ["Heading 1", "Título 1"]
		},
		heading2: {
			type: "paragraph",
			names: ["Heading 2", "Título 2"]
		},
		heading3: {
			type: "paragraph",
			names: ["Heading 3", "Título 3"]
		},
		heading4: {
			type: "paragraph",
			names: ["Heading 4", "Título 4"]
		},
		heading5: {
			type: "paragraph",
			names: ["Heading 5", "Título 5"]
		},
		heading6: {
			type: "paragraph",
			names: ["Heading 6", "Título 6"]
		},
		heading7: {
			type: "paragraph",
			names: ["Heading 7", "Título 7"]
		},
		heading8: {
			type: "paragraph",
			names: ["Heading 8", "Título 8"]
		},
		heading9: {
			type: "paragraph",
			names: ["Heading 9", "Título 9"]
		},
		title: {
			type: "paragraph",
			names: ["Title", "Título"]
		},
		subtitle: {
			type: "paragraph",
			names: ["Subtitle", "Subtítulo"]
		},
		caption: {
			type: "paragraph",
			names: ["Caption", "Legenda"]
		},
		quote: {
			type: "paragraph",
			names: ["Quote", "Citação"]
		},
		emphasis: {
			type: "character",
			names: ["Emphasis", "Ênfase"]
		},
		strong: {
			type: "character",
			names: ["Strong", "Forte"]
		},
		header: {
			type: "paragraph",
			names: ["Header", "Cabeçalho"]
		},
		footer: {
			type: "paragraph",
			names: ["Footer", "Rodapé"]
		},
		footnoteText: {
			type: "paragraph",
			names: ["Footnote Text", "Texto de nota de rodapé"]
		},
		footnoteReference: {
			type: "character",
			names: ["Footnote Reference", "Referência de nota de rodapé"]
		}
	}, to = (e) => e.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[\s_-]+/g, "");
	function no(e) {
		if (!0 === e.customStyle || "table" === e.type) return;
		const t = to(e.id), n = to(e.name);
		for (const r of Object.keys(eo)) {
			const o = eo[r];
			if (o.type !== e.type) continue;
			const i = o.names.map(to);
			if ((t === to(r) || i.includes(t)) && i.includes(n)) return r;
		}
	}
	function ro(e) {
		if (!e) return;
		const t = Bn(e, "val");
		if ("nil" === t || "none" === t) return {
			width: 0,
			type: "none",
			color: "transparent"
		};
		const n = Number(Bn(e, "sz")), r = Number.isFinite(n) && n > 0 ? cr(n / 8, 4) : .75, o = fr(Bn(e, "color")) ?? "#000000", i = t?.toLowerCase() ?? "single";
		return {
			width: r,
			type: i.includes("dotted") || i.includes("dot") ? "dotted" : i.includes("dash") ? "dashed" : "solid",
			color: o
		};
	}
	function oo(e) {
		return e ? {
			borderTop: ro(Ln(e, Cn, "top")),
			borderRight: ro(Ln(e, Cn, "right")),
			borderBottom: ro(Ln(e, Cn, "bottom")),
			borderLeft: ro(Ln(e, Cn, "left")),
			borderStart: ro(Ln(e, Cn, "start")),
			borderEnd: ro(Ln(e, Cn, "end")),
			borderTopLeftToBottomRight: ro(Ln(e, Cn, "tl2br")),
			borderTopRightToBottomLeft: ro(Ln(e, Cn, "tr2bl")),
			borderBetween: ro(Ln(e, Cn, "between")),
			borderBar: ro(Ln(e, Cn, "bar"))
		} : {};
	}
	function io(e) {
		const t = Object.entries(e).filter(([, e]) => void 0 !== e);
		return t.length > 0 ? Object.fromEntries(t) : void 0;
	}
	function ao(e) {
		return Object.keys(e).length > 0 ? e : void 0;
	}
	function so(e, t) {
		return ao({
			...e ?? {},
			...t ?? {}
		});
	}
	function lo(e, t) {
		return fr(Bn(e, "fill")) || (t ? br(e, t) : void 0);
	}
	function co(e) {
		const t = Ln(e, An, "solidFill");
		if (t) {
			const e = function(e) {
				const t = Ln(e, An, "srgbClr");
				if (!t) return null;
				const n = Bn(t, "val");
				return n ? fr(n) ?? null : null;
			}(t);
			if (e) return {
				type: "solid",
				color: e
			};
		}
		const n = Ln(e, An, "gradFill");
		if (n) {
			const e = Ln(n, An, "gsLst");
			if (e) {
				const t = [];
				for (let n = 0; n < e.childNodes.length; n++) {
					const r = e.childNodes[n];
					if (r?.nodeType !== r.ELEMENT_NODE) continue;
					const o = r;
					if ("http://schemas.microsoft.com/office/word/2010/wordml" !== o.namespaceURI || "gs" !== o.localName) continue;
					const i = Bn(o, "pos"), a = null !== i ? Number(i) / ae : NaN;
					if (!Number.isFinite(a)) continue;
					const s = Ln(o, An, "srgbClr");
					if (!s) continue;
					const l = Bn(s, "val");
					if (!l) continue;
					const c = fr(l);
					if (!c) continue;
					const u = Ln(s, An, "alpha"), d = u ? Bn(u, "val") : null, p = null !== d ? Number(d) / ae : void 0, f = {
						position: a,
						color: c
					};
					void 0 !== p && Number.isFinite(p) && (f.alpha = p), t.push(f);
				}
				if (t.length > 0) {
					const e = Ln(n, An, "lin"), r = e ? Bn(e, "ang") : null, o = null !== r ? Number(r) / se : void 0, i = {
						type: "gradient",
						stops: t
					};
					return void 0 !== o && Number.isFinite(o) && (i.angle = o), i;
				}
			}
		}
		return null;
	}
	function uo(e) {
		const t = Ln(e, An, "srgbClr");
		if (!t) return null;
		const n = Bn(t, "val"), r = n ? fr(n) ?? null : null;
		if (!r) return null;
		const o = Ln(t, An, "alpha"), i = o ? Bn(o, "val") : null, a = null !== i && Number.isFinite(Number(i)) ? Number(i) / ae : void 0;
		return {
			color: r,
			...void 0 !== a ? { alpha: a } : {}
		};
	}
	function po(e, t) {
		if (!e) return;
		const n = Me(e, t, pe), r = Me(void 0, t, pe), o = (e, t) => e !== t ? e : void 0, i = (e, t, n) => void 0 !== e ? e : o(t, n);
		return io({
			styleId: e.styleId,
			bold: i(e.bold, n.bold, r.bold),
			italic: i(e.italic, n.italic, r.italic),
			underline: i(e.underline, n.underline, r.underline),
			underlineStyle: i(e.underlineStyle, n.underlineStyle, r.underlineStyle),
			underlineColor: o(n.underlineColor, r.underlineColor),
			strike: i(e.strike, n.strike, r.strike),
			doubleStrike: i(e.doubleStrike, n.doubleStrike, r.doubleStrike),
			superscript: i(e.superscript, n.superscript, r.superscript),
			subscript: i(e.subscript, n.subscript, r.subscript),
			smallCaps: i(e.smallCaps, n.smallCaps, r.smallCaps),
			allCaps: i(e.allCaps, n.allCaps, r.allCaps),
			hidden: i(e.hidden, n.hidden, r.hidden),
			noProof: i(e.noProof, n.noProof, r.noProof),
			webHidden: i(e.webHidden, n.webHidden, r.webHidden),
			specVanish: i(e.specVanish, n.specVanish, r.specVanish),
			rtl: i(e.rtl, n.rtl, r.rtl),
			complexScript: i(e.complexScript, n.complexScript, r.complexScript),
			snapToGrid: i(e.snapToGrid, n.snapToGrid, r.snapToGrid),
			outline: i(e.outline, n.outline, r.outline),
			shadow: i(e.shadow, n.shadow, r.shadow),
			emboss: i(e.emboss, n.emboss, r.emboss),
			imprint: i(e.imprint, n.imprint, r.imprint),
			fitText: o(n.fitText, r.fitText),
			emphasisMark: o(n.emphasisMark, r.emphasisMark),
			textBorder: o(n.textBorder, r.textBorder),
			textEffect: o(n.textEffect, r.textEffect),
			characterScale: o(n.characterScale, r.characterScale),
			characterSpacing: o(n.characterSpacing, r.characterSpacing),
			baselineShift: o(n.baselineShift, r.baselineShift),
			kerningThreshold: o(n.kerningThreshold, r.kerningThreshold),
			ligatures: o(n.ligatures, r.ligatures),
			numberSpacing: o(n.numberSpacing, r.numberSpacing),
			numberForm: o(n.numberForm, r.numberForm),
			stylisticSet: o(n.stylisticSet, r.stylisticSet),
			contextualAlternates: i(e.contextualAlternates, n.contextualAlternates, r.contextualAlternates),
			fontFamily: i(e.fontFamily, n.fontFamily, r.fontFamily),
			fontSize: i(e.fontSize, n.fontSize, r.fontSize),
			color: o(n.color, r.color),
			textFill: o(n.textFill, r.textFill),
			textOutline: o(n.textOutline, r.textOutline),
			textShadow: o(n.textShadow, r.textShadow),
			glow: o(n.glow, r.glow),
			reflection: o(n.reflection, r.reflection),
			scene3dXml: o(n.scene3dXml, r.scene3dXml),
			props3dXml: o(n.props3dXml, r.props3dXml),
			highlight: o(n.highlight, r.highlight),
			shading: o(n.shading, r.shading),
			language: o(n.language, r.language),
			link: o(n.link, r.link),
			propertyRevision: e.propertyRevision ? {
				...e.propertyRevision,
				previous: po(e.propertyRevision.previous, t) ?? {}
			} : void 0
		});
	}
	function fo(e, t) {
		if (!e) return;
		const n = {}, r = qn(e, "rStyle");
		r && (n.styleId = r);
		const o = Hn(e, "b"), i = Hn(e, "bCs");
		void 0 === o && void 0 === i || (n.bold = !0 === o || !0 === i);
		const a = Hn(e, "i"), s = Hn(e, "iCs");
		void 0 === a && void 0 === s || (n.italic = !0 === a || !0 === s);
		const l = Hn(e, "strike");
		void 0 !== l && (n.strike = l);
		const c = Hn(e, "dstrike");
		void 0 !== c && (n.doubleStrike = c);
		const u = Hn(e, "smallCaps");
		void 0 !== u && (n.smallCaps = u);
		const d = Hn(e, "caps");
		void 0 !== d && (n.allCaps = d);
		const p = Hn(e, "vanish");
		void 0 !== p && (n.hidden = p);
		const f = Hn(e, "noProof");
		void 0 !== f && (n.noProof = f);
		const h = Hn(e, "webHidden");
		void 0 !== h && (n.webHidden = h);
		const m = Hn(e, "specVanish");
		void 0 !== m && (n.specVanish = m);
		const g = Hn(e, "rtl");
		void 0 !== g && (n.rtl = g);
		const w = Hn(e, "cs");
		void 0 !== w && (n.complexScript = w);
		const v = Hn(e, "snapToGrid");
		void 0 !== v && (n.snapToGrid = v);
		const y = Hn(e, "outline");
		void 0 !== y && (n.outline = y);
		const x = Hn(e, "shadow");
		void 0 !== x && (n.shadow = x);
		const k = Hn(e, "emboss");
		void 0 !== k && (n.emboss = k);
		const S = Hn(e, "imprint");
		void 0 !== S && (n.imprint = S);
		const N = Bn(Ln(e, Cn, "em"), "val");
		"dot" !== N && "comma" !== N && "circle" !== N && "underDot" !== N && "none" !== N || (n.emphasisMark = N);
		const E = Bn(Ln(e, Cn, "fitText"), "val");
		if (E) {
			const e = pr(E);
			void 0 !== e && e > 0 && (n.fitText = e);
		}
		const I = ro(Ln(e, Cn, "bdr"));
		I && (n.textBorder = I);
		const T = Bn(Ln(e, Cn, "effect"), "val");
		T && (n.textEffect = T);
		const C = Bn(Ln(e, Cn, "w"), "val");
		if (C) {
			const e = Number(C);
			Number.isFinite(e) && e > 0 && (n.characterScale = e);
		}
		const $ = Bn(Ln(e, Cn, "spacing"), "val");
		if ($) {
			const e = pr($);
			void 0 !== e && (n.characterSpacing = e);
		}
		const A = Bn(Ln(e, Cn, "position"), "val");
		if (A) {
			const e = Number(A);
			Number.isFinite(e) && (n.baselineShift = e / 2);
		}
		const _ = Bn(Ln(e, Cn, "kern"), "val");
		if (_) {
			const e = Number(_);
			Number.isFinite(e) && e >= 0 && (n.kerningThreshold = e / 2);
		}
		const P = Bn(Ln(e, An, "ligatures"), "val");
		"none" !== P && "standard" !== P && "contextual" !== P && "historical" !== P && "standardContextual" !== P || (n.ligatures = P);
		const R = Bn(Ln(e, An, "numSpacing"), "val");
		"proportional" !== R && "tabular" !== R || (n.numberSpacing = R);
		const M = Bn(Ln(e, An, "numForm"), "val");
		"lining" !== M && "oldStyle" !== M || (n.numberForm = M);
		const D = Bn(Ln(e, An, "stylisticSets"), "val");
		if (D) {
			const e = /^[0-9a-fA-F]+$/.test(D) && D.length > 2 ? Number.parseInt(D, 16) : Number(D);
			if (Number.isFinite(e) && e > 0) {
				for (let t = 1; t <= 20; t += 1) if (e & 1 << t - 1) {
					n.stylisticSet = t;
					break;
				}
			}
		}
		const L = Bn(Ln(e, An, "cntxtAlts"), "val");
		null === L ? Ln(e, "http://schemas.microsoft.com/office/word/2010/wordml", "cntxtAlts") && (n.contextualAlternates = !0) : n.contextualAlternates = jn(L);
		const O = Ln(e, Cn, "u"), F = Bn(O, "val");
		if (O) {
			n.underline = "none" !== F, n.underlineStyle = "none" === F ? null : F || "single";
			const e = Bn(O, "color");
			e && "auto" !== e && (n.underlineColor = fr(e));
		}
		const B = Bn(Ln(e, Cn, "vertAlign"), "val");
		"superscript" !== B && "subscript" !== B && "baseline" !== B || (n.superscript = "superscript" === B, n.subscript = "subscript" === B);
		const U = Ln(e, Cn, "rFonts"), z = Bn(U, "ascii") ?? Bn(U, "hAnsi") ?? Bn(U, "cs") ?? Bn(U, "eastAsia") ?? function(e, t) {
			const n = Bn(e, "asciiTheme") ?? Bn(e, "hAnsiTheme") ?? Bn(e, "eastAsiaTheme") ?? Bn(e, "cstheme");
			if (!n) return;
			const r = "majorAscii" === n || "majorHAnsi" === n ? "majorHAnsi" : "minorAscii" === n || "minorHAnsi" === n ? "minorHAnsi" : "majorEastAsia" === n ? "majorEastAsia" : "minorEastAsia" === n ? "minorEastAsia" : "majorBidi" === n ? "majorBidi" : "minorBidi" === n ? "minorBidi" : void 0;
			return r ? t[r] : void 0;
		}(U, t.fonts);
		z && (n.fontFamily = function(e) {
			const t = e?.trim();
			if (t) return `${/[\s,]/.test(t) ? `"${t.replace(/"/g, "\\\"")}"` : t}, ${/times/i.test(t) ? "serif" : "sans-serif"}`;
		}(z));
		const j = Bn(Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "sz") ?? Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "szCs"), "val");
		if (j) {
			const e = function(e) {
				const t = e ? Number(e) : NaN;
				return Number.isFinite(t) ? cr(t / 2 / 72 * 96, 4) : null;
			}(j);
			null !== e && (n.fontSize = e);
		}
		const H = Ln(e, Cn, "color"), q = Bn(H, "val");
		if (q && "auto" !== q) n.color = fr(q);
		else if ("auto" !== q) {
			const e = br(H, t.colors);
			e && (n.color = e);
		}
		const W = On(e, "textFill");
		if (W) {
			const e = co(W);
			e && (n.textFill = e);
		}
		const X = On(e, "textOutline");
		if (X) {
			const e = X.getAttributeNS(An, "w"), t = null !== e ? Number(e) : NaN, r = { widthPt: Number.isFinite(t) && t > 0 ? t / oe : .5 }, o = co(X);
			o && (r.fill = o, "solid" === o.type ? r.color = o.color : "gradient" === o.type && o.stops[0] && (r.color = o.stops[0].color)), n.textOutline = r;
		}
		const V = On(e, "shadow");
		if (V) {
			const e = function(e) {
				const t = uo(e);
				if (!t) return null;
				const n = e.getAttributeNS(An, "blurRad"), r = e.getAttributeNS(An, "dist"), o = e.getAttributeNS(An, "dir"), i = n ? Number(n) / oe : 0, a = r ? Number(r) / oe : 0, s = o ? Number(o) / se : 0;
				return {
					color: t.color,
					...void 0 !== t.alpha ? { alpha: t.alpha } : {},
					blurPt: i,
					distPt: a,
					dirDeg: s
				};
			}(V);
			e && (n.textShadow = e);
		}
		const G = On(e, "glow");
		if (G) {
			const e = function(e) {
				const t = uo(e);
				if (!t) return null;
				const n = e.getAttributeNS(An, "rad"), r = n ? Number(n) / oe : 0;
				return {
					color: t.color,
					...void 0 !== t.alpha ? { alpha: t.alpha } : {},
					radiusPt: r
				};
			}(G);
			e && (n.glow = e);
		}
		const Z = On(e, "reflection");
		Z && (n.reflection = function(e) {
			const t = e.getAttributeNS(An, "blurRad"), n = e.getAttributeNS(An, "stA"), r = e.getAttributeNS(An, "stPos"), o = e.getAttributeNS(An, "endA"), i = e.getAttributeNS(An, "endPos"), a = e.getAttributeNS(An, "dist");
			return {
				blurPt: t ? Number(t) / oe : 0,
				startAlpha: null !== n ? Number(n) / ae : .55,
				startPos: null !== r ? Number(r) / ae : 0,
				endAlpha: null !== o ? Number(o) / ae : 0,
				endPos: null !== i ? Number(i) / ae : 1,
				distPt: a ? Number(a) / oe : 0
			};
		}(Z));
		const Y = On(e, "scene3d");
		Y && (n.scene3dXml = new b.XMLSerializer().serializeToString(Y));
		const J = On(e, "props3d");
		J && (n.props3dXml = new b.XMLSerializer().serializeToString(J));
		const Q = Bn(Ln(e, Cn, "highlight"), "val");
		Q && "none" !== Q && (n.highlight = Q);
		const K = lo(Ln(e, Cn, "shd"), t.colors);
		K && (n.shading = K);
		const ee = Ln(e, Cn, "lang");
		if (ee) {
			const e = Bn(ee, "val"), t = Bn(ee, "eastAsia"), r = Bn(ee, "bidi"), o = {};
			e && (o.value = e), t && (o.eastAsia = t), r && (o.bidi = r), Object.keys(o).length > 0 && (n.language = o);
		}
		const te = Ln(e, Cn, "rPrChange"), ne = jr(te), re = Ln(te, Cn, "rPr");
		return ne && re && (n.propertyRevision = {
			...ne,
			type: "property",
			previous: fo(re, t) ?? {}
		}), ao(n);
	}
	const ho = [
		["firstRow", "firstRow"],
		["lastRow", "lastRow"],
		["firstColumn", "firstCol"],
		["lastColumn", "lastCol"],
		["oddVBand", "band1Vert"],
		["evenVBand", "band2Vert"],
		["oddHBand", "band1Horz"],
		["evenHBand", "band2Horz"],
		["firstRowFirstColumn", "nwCell"],
		["firstRowLastColumn", "neCell"],
		["lastRowFirstColumn", "swCell"],
		["lastRowLastColumn", "seCell"]
	], mo = [
		["top", "borderTop"],
		["left", "borderLeft"],
		["bottom", "borderBottom"],
		["right", "borderRight"],
		["insideH", "borderInsideH"],
		["insideV", "borderInsideV"]
	];
	function go(e) {
		if (!e) return;
		const t = Bn(e, "type"), n = Bn(e, "w");
		if ("auto" === t) return "auto";
		if ("pct" === t) {
			if (!n) return;
			const e = n.trim().endsWith("%") ? Number.parseFloat(n) : Number(n) / 50;
			return Number.isFinite(e) ? `${cr(e, 4)}%` : void 0;
		}
		return pr(n);
	}
	function wo(e, t) {
		const n = Bn(Ln(e, Cn, t), "val"), r = n ? Number(n) : NaN;
		return Number.isFinite(r) && r > 0 ? Math.floor(r) : void 0;
	}
	function bo(e) {
		const t = Ln(e, Cn, "cnfStyle");
		if (!t) return;
		const n = Bn(t, "val") ?? "", r = {};
		return ho.forEach(([e, o], i) => {
			const a = Bn(t, e);
			"1" === a || "true" === a || "on" === a ? r[o] = !0 : "0" === a || "false" === a || "off" === a ? r[o] = !1 : 12 === n.length && "1" === n[i] && (r[o] = !0);
		}), Object.keys(r).length > 0 ? r : void 0;
	}
	function vo(e) {
		const t = Bn(e, "date"), n = t ? Date.parse(t) : NaN;
		return {
			id: Bn(e, "id") ?? `revision:${e.localName}`,
			author: Bn(e, "author") ?? "Unknown",
			date: Number.isFinite(n) ? n : 0
		};
	}
	function yo(e) {
		if (!e) return;
		const t = Ln(e, Cn, "tblPrEx");
		return t ? {
			...vo(e),
			type: "property",
			previous: ko(t) ?? {}
		} : void 0;
	}
	function xo(e) {
		if (!e) return;
		const t = (t) => pr(Bn(Ln(e, Cn, t), "w")), n = {}, r = t("top"), o = t("right"), i = t("bottom"), a = t("left"), s = t("start"), l = t("end");
		return void 0 !== r && (n.top = r), void 0 !== o && (n.right = o), void 0 !== i && (n.bottom = i), void 0 !== a && (n.left = a), void 0 !== s && (n.start = s), void 0 !== l && (n.end = l), Object.keys(n).length > 0 ? n : void 0;
	}
	function ko(e, t) {
		const n = {};
		t && (n.styleId = t);
		const r = Bn(Ln(e, Cn, "tblCaption"), "val");
		r && (n.altTitle = r);
		const o = Bn(Ln(e, Cn, "tblDescription"), "val");
		o && (n.altDescription = o);
		const i = go(Ln(e, Cn, "tblW"));
		void 0 !== i && (n.width = i);
		const a = go(Ln(e, Cn, "tblInd"));
		void 0 !== a && (n.indentLeft = a);
		const s = Bn(Ln(e, Cn, "jc"), "val");
		"left" === s || "start" === s ? n.align = "left" : "center" === s ? n.align = "center" : "right" !== s && "end" !== s || (n.align = "right");
		const l = function(e) {
			const t = Bn(Ln(e, Cn, "tblLayout"), "type");
			return "fixed" === t || "autofit" === t ? t : void 0;
		}(e);
		l && (n.layout = l);
		const c = go(Ln(e, Cn, "tblCellSpacing"));
		void 0 !== c && (n.cellSpacing = c);
		const u = (d = Ln(e, Cn, "tblBorders")) ? {
			...oo(d),
			borderInsideH: ro(Ln(d, Cn, "insideH")),
			borderInsideV: ro(Ln(d, Cn, "insideV"))
		} : {};
		var d;
		Object.keys(u).length > 0 && (n.borders = u);
		const p = xo(Ln(e, Cn, "tblCellMar"));
		p && (n.defaultCellMargins = p);
		const f = e ? Hn(e, "bidiVisual") : void 0;
		void 0 !== f && (n.bidiVisual = f);
		const h = Bn(Ln(e, Cn, "tblOverlap"), "val");
		"overlap" !== h && "never" !== h || (n.tblOverlap = h);
		const m = function(e) {
			const t = Ln(e, Cn, "tblpPr");
			if (!t || !t.attributes || 0 === t.attributes.length) return;
			const n = {};
			for (let l = 0; l < t.attributes.length; l += 1) {
				const e = t.attributes.item(l);
				"http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== e?.namespaceURI && "w" !== e?.prefix || (n[e.localName || e.name.replace(/^w:/, "")] = e.value);
			}
			const r = (e) => pr(n[e] ?? null), o = "margin" === n.horzAnchor || "page" === n.horzAnchor || "text" === n.horzAnchor ? n.horzAnchor : void 0, i = "margin" === n.vertAnchor || "page" === n.vertAnchor || "text" === n.vertAnchor ? n.vertAnchor : void 0, a = "left" === n.tblpXSpec || "center" === n.tblpXSpec || "right" === n.tblpXSpec || "inside" === n.tblpXSpec || "outside" === n.tblpXSpec ? n.tblpXSpec : void 0, s = "top" === n.tblpYSpec || "center" === n.tblpYSpec || "bottom" === n.tblpYSpec || "inside" === n.tblpYSpec || "outside" === n.tblpYSpec ? n.tblpYSpec : void 0;
			return {
				...o ? { horizontalAnchor: o } : {},
				...i ? { verticalAnchor: i } : {},
				...void 0 !== r("tblpX") ? { x: r("tblpX") } : {},
				...void 0 !== r("tblpY") ? { y: r("tblpY") } : {},
				...a ? { xAlign: a } : {},
				...s ? { yAlign: s } : {},
				...void 0 !== r("topFromText") ? { distanceTop: r("topFromText") } : {},
				...void 0 !== r("rightFromText") ? { distanceRight: r("rightFromText") } : {},
				...void 0 !== r("bottomFromText") ? { distanceBottom: r("bottomFromText") } : {},
				...void 0 !== r("leftFromText") ? { distanceLeft: r("leftFromText") } : {}
			};
		}(e);
		m && (n.floating = m);
		const g = wo(e, "tblStyleRowBandSize");
		void 0 !== g && (n.rowBandSize = g);
		const w = wo(e, "tblStyleColBandSize");
		void 0 !== w && (n.colBandSize = w);
		const b = Ln(e, Cn, "tblLook");
		if (b) {
			const e = Bn(b, "val"), t = e ? Number.parseInt(e, 16) : NaN, r = (e, n, r) => {
				const o = Bn(b, e);
				return null !== o && "" !== o ? "1" === o || "true" === o || "on" === o : Number.isFinite(t) ? 0 !== (t & n) : r;
			};
			n.tblLook = {
				firstRow: r("firstRow", 32, !0),
				lastRow: r("lastRow", 64, !1),
				firstCol: r("firstColumn", 128, !0),
				lastCol: r("lastColumn", 256, !1),
				noHBand: r("noHBand", 512, !1),
				noVBand: r("noVBand", 1024, !1)
			};
		}
		const v = Ln(e, Cn, "tblPrChange"), y = Ln(v, Cn, "tblPr");
		return v && y && (n.revision = {
			...vo(v),
			type: "property",
			previous: ko(y) ?? {}
		}), ao(n);
	}
	function So(e) {
		if (!e) return;
		const t = {}, n = Hn(e, "tblHeader");
		void 0 !== n && (t.isHeader = n);
		const r = wo(e, "gridBefore");
		void 0 !== r && (t.gridBefore = r);
		const o = wo(e, "gridAfter");
		void 0 !== o && (t.gridAfter = o);
		const i = go(Ln(e, Cn, "wBefore"));
		void 0 !== i && (t.widthBefore = i);
		const a = go(Ln(e, Cn, "wAfter"));
		void 0 !== a && (t.widthAfter = a);
		const s = Ln(e, Cn, "trHeight"), l = pr(Bn(s, "val"));
		void 0 !== l && (t.height = l);
		const c = Bn(s, "hRule");
		"auto" !== c && "exact" !== c && "atLeast" !== c || (t.heightRule = c);
		const u = go(Ln(e, Cn, "tblCellSpacing"));
		void 0 !== u && (t.cellSpacing = u);
		const d = Bn(Ln(e, Cn, "jc"), "val");
		"left" === d || "start" === d ? t.align = "left" : "center" === d ? t.align = "center" : "right" !== d && "end" !== d || (t.align = "right");
		const p = Hn(e, "cantSplit");
		void 0 !== p && (t.cantSplit = p);
		const f = Hn(e, "hidden");
		void 0 !== f && (t.hidden = f);
		const h = Ln(e, Cn, "trPrChange"), m = Ln(h, Cn, "trPr");
		h && m && (t.propertyRevision = {
			...vo(h),
			type: "property",
			previous: So(m) ?? {}
		});
		const g = Ln(e, Cn, "ins"), w = Ln(e, Cn, "del"), b = g ?? w;
		return b && (t.revision = {
			...vo(b),
			type: g ? "insert" : "delete"
		}), ao(t);
	}
	function No(e) {
		if (!e) return 1;
		const t = Bn(Ln(e, Cn, "gridSpan"), "val"), n = t ? Number(t) : 1;
		return Number.isFinite(n) && n > 1 ? Math.floor(n) : 1;
	}
	function Eo(e) {
		if (!e) return;
		const t = Ln(e, Cn, "vMerge");
		return t ? "restart" === Bn(t, "val") ? "restart" : "continue" : void 0;
	}
	function Io(e) {
		if (!e) return;
		const t = Ln(e, Cn, "hMerge");
		return t ? "restart" === Bn(t, "val") ? "restart" : "continue" : void 0;
	}
	function To(e, t, n) {
		if (!e) {
			if (!t) return;
			return ao({
				paddingTop: t.top,
				paddingRight: t.right,
				paddingBottom: t.bottom,
				paddingLeft: t.left,
				paddingStart: t.start,
				paddingEnd: t.end
			});
		}
		const r = {
			...void 0 !== t?.top ? { paddingTop: t.top } : {},
			...void 0 !== t?.right ? { paddingRight: t.right } : {},
			...void 0 !== t?.bottom ? { paddingBottom: t.bottom } : {},
			...void 0 !== t?.left ? { paddingLeft: t.left } : {},
			...void 0 !== t?.start ? { paddingStart: t.start } : {},
			...void 0 !== t?.end ? { paddingEnd: t.end } : {}
		}, o = lo(Ln(e, Cn, "shd"), n);
		o && (r.shading = o);
		const i = Ln(e, Cn, "tcW"), a = Bn(i, "type"), s = Bn(i, "w");
		if ("dxa" === a) {
			const e = pr(s);
			void 0 !== e && (r.width = e);
		} else if ("pct" === a && s) {
			const e = Number(s);
			Number.isFinite(e) && (r.width = `${cr(e / 50, 4)}%`);
		}
		const l = xo(Ln(e, Cn, "tcMar"));
		l && (void 0 !== l.top && (r.paddingTop = l.top), void 0 !== l.bottom && (r.paddingBottom = l.bottom), void 0 !== l.left && (r.paddingLeft = l.left), void 0 !== l.right && (r.paddingRight = l.right), void 0 !== l.start && (r.paddingStart = l.start), void 0 !== l.end && (r.paddingEnd = l.end));
		const c = function(e) {
			if (!e) return;
			const t = Bn(Ln(e, Cn, "vAlign"), "val");
			return "top" === t || "bottom" === t ? t : "center" === t ? "middle" : void 0;
		}(e);
		c && (r.verticalAlign = c);
		const u = Dn(Bn(Ln(e, Cn, "textDirection"), "val"));
		u && (r.textDirection = u);
		const d = Hn(e, "noWrap");
		void 0 !== d && (r.noWrap = d);
		const p = Hn(e, "tcFitText");
		void 0 !== p && (r.fitText = p);
		const f = Hn(e, "hideMark");
		void 0 !== f && (r.hideMark = f);
		const h = Bn(Ln(e, Cn, "headers"), "val");
		h && (r.headers = h);
		const m = Ln(e, Cn, "tcPrChange"), g = Ln(m, Cn, "tcPr");
		m && g && (r.propertyRevision = {
			...vo(m),
			type: "property",
			previous: To(g, void 0, n) ?? {}
		});
		const w = Ln(e, Cn, "cellIns"), b = Ln(e, Cn, "cellDel"), v = Ln(e, Cn, "cellMerge"), y = w ?? b ?? v;
		if (y) {
			const e = function(e) {
				return "rest" === e || "restart" === e ? "restart" : "cont" === e || "continue" === e ? "continue" : void 0;
			}(Bn(y, "vMergeOrig"));
			r.revision = {
				...vo(y),
				type: w ? "insert" : b ? "delete" : "merge",
				...v && e ? { previous: { vMerge: e } } : {}
			};
		}
		for (const [x, k] of Object.entries(function(e) {
			return e ? oo(Ln(e, Cn, "tcBorders")) : {};
		}(e))) k && (r[x] = k);
		return ao(r);
	}
	function Co(e) {
		const t = Ln(e, Cn, "trPr");
		return !!t && !0 === Hn(t, "tblHeader");
	}
	function $o(e) {
		if (!e) return;
		const t = De(e, pe), n = De(void 0, pe);
		return io({
			styleId: e.styleId,
			align: t.align !== n.align ? t.align : void 0,
			spacingBefore: t.spacingBefore !== n.spacingBefore ? t.spacingBefore : void 0,
			spacingAfter: t.spacingAfter !== n.spacingAfter ? t.spacingAfter : void 0,
			contextualSpacing: void 0 !== e.contextualSpacing || t.contextualSpacing !== n.contextualSpacing ? t.contextualSpacing : void 0,
			lineHeight: t.lineHeight !== n.lineHeight ? t.lineHeight : void 0,
			lineRule: t.lineRule ?? void 0,
			lineGridPitch: e.lineGridPitch ?? void 0,
			snapToGrid: void 0 !== e.snapToGrid || t.snapToGrid !== n.snapToGrid ? t.snapToGrid : void 0,
			indentLeft: void 0 !== e.indentLeft || t.indentLeft !== n.indentLeft ? t.indentLeft : void 0,
			indentRight: void 0 !== e.indentRight || t.indentRight !== n.indentRight ? t.indentRight : void 0,
			indentFirstLine: void 0 !== e.indentFirstLine || t.indentFirstLine !== n.indentFirstLine ? t.indentFirstLine : void 0,
			indentHanging: void 0 !== e.indentHanging || t.indentHanging !== n.indentHanging ? t.indentHanging : void 0,
			mirrorIndents: void 0 !== e.mirrorIndents || t.mirrorIndents !== n.mirrorIndents ? t.mirrorIndents : void 0,
			pageBreakBefore: void 0 !== e.pageBreakBefore || t.pageBreakBefore !== n.pageBreakBefore ? t.pageBreakBefore : void 0,
			keepWithNext: void 0 !== e.keepWithNext || t.keepWithNext !== n.keepWithNext ? t.keepWithNext : void 0,
			keepLinesTogether: void 0 !== e.keepLinesTogether || t.keepLinesTogether !== n.keepLinesTogether ? t.keepLinesTogether : void 0,
			widowControl: void 0 !== e.widowControl || t.widowControl !== n.widowControl ? t.widowControl : void 0,
			shading: e.shading ?? void 0,
			borderTop: e.borderTop ?? void 0,
			borderRight: e.borderRight ?? void 0,
			borderBottom: e.borderBottom ?? void 0,
			borderLeft: e.borderLeft ?? void 0,
			tabs: e.tabs ?? void 0,
			textDirection: e.textDirection ?? void 0,
			outlineLevel: e.outlineLevel ?? void 0,
			suppressLineNumbers: void 0 !== e.suppressLineNumbers || t.suppressLineNumbers !== n.suppressLineNumbers ? t.suppressLineNumbers : void 0,
			suppressAutoHyphens: void 0 !== e.suppressAutoHyphens || t.suppressAutoHyphens !== n.suppressAutoHyphens ? t.suppressAutoHyphens : void 0,
			bidi: void 0 !== e.bidi || t.bidi !== n.bidi ? t.bidi : void 0,
			kinsoku: void 0 !== e.kinsoku || t.kinsoku !== n.kinsoku ? t.kinsoku : void 0,
			wordWrap: void 0 !== e.wordWrap || t.wordWrap !== n.wordWrap ? t.wordWrap : void 0,
			overflowPunct: void 0 !== e.overflowPunct || t.overflowPunct !== n.overflowPunct ? t.overflowPunct : void 0,
			topLinePunct: void 0 !== e.topLinePunct || t.topLinePunct !== n.topLinePunct ? t.topLinePunct : void 0,
			autoSpaceDE: void 0 !== e.autoSpaceDE || t.autoSpaceDE !== n.autoSpaceDE ? t.autoSpaceDE : void 0,
			autoSpaceDN: void 0 !== e.autoSpaceDN || t.autoSpaceDN !== n.autoSpaceDN ? t.autoSpaceDN : void 0,
			adjustRightInd: void 0 !== e.adjustRightInd || t.adjustRightInd !== n.adjustRightInd ? t.adjustRightInd : void 0,
			textAlignment: e.textAlignment ?? void 0,
			textboxTightWrap: e.textboxTightWrap ?? void 0,
			divId: e.divId ?? void 0,
			conditionalStyle: e.conditionalStyle ?? void 0,
			borderBetween: e.borderBetween ?? void 0,
			borderBar: e.borderBar ?? void 0,
			framePrXml: e.framePrXml ?? void 0,
			propertyRevision: e.propertyRevision ? {
				...e.propertyRevision,
				previous: $o(e.propertyRevision.previous) ?? {}
			} : void 0
		});
	}
	function Ao(e) {
		return void 0 !== e?.lineHeight ? e : {
			...e ?? {},
			lineHeight: 1.1
		};
	}
	function _o(e, t) {
		if (!e) return;
		const n = {}, r = qn(e, "pStyle");
		r && (n.styleId = r);
		const o = Bn(Ln(e, Cn, "jc"), "val");
		"left" === o || "start" === o || "center" === o || "right" === o || "end" === o || "justify" === o ? n.align = "start" === o ? "left" : "end" === o ? "right" : o : "both" !== o && "distribute" !== o || (n.align = "justify");
		const i = Ln(e, Cn, "spacing"), a = Bn(i, "before"), s = Bn(i, "after"), l = Bn(i, "line"), c = Bn(i, "lineRule");
		a && (n.spacingBefore = ur(a, 0)), s && (n.spacingAfter = ur(s, 0)), l && ("exact" === c || "atLeast" === c ? (n.lineHeight = cr(Number(l) / 1440 * 96, 4), n.lineRule = c) : n.lineHeight = Number(l) / 240);
		const u = Hn(e, "contextualSpacing");
		void 0 !== u && (n.contextualSpacing = u);
		const d = Hn(e, "snapToGrid");
		void 0 !== d && (n.snapToGrid = d);
		const p = Ln(e, Cn, "ind"), f = Bn(p, "start") ?? Bn(p, "left"), h = Bn(p, "end") ?? Bn(p, "right"), m = Bn(p, "firstLine"), g = Bn(p, "hanging");
		f && (n.indentLeft = ur(f, 0)), h && (n.indentRight = ur(h, 0)), g ? (n.indentHanging = ur(g, 0), n.indentFirstLine = void 0) : m && (n.indentFirstLine = ur(m, 0));
		const w = function(e) {
			const t = Ln(e, Cn, "tabs");
			if (!t) return [];
			const n = [];
			for (const r of Rn(t, Cn, "tab")) {
				const e = pr(Bn(r, "pos"));
				if (void 0 === e) continue;
				const t = Bn(r, "val"), o = "center" === t || "right" === t || "decimal" === t || "bar" === t || "clear" === t ? t : "left", i = Bn(r, "leader"), a = "dot" === i || "hyphen" === i || "underscore" === i || "heavy" === i || "middleDot" === i ? i : "none" === i ? "none" : void 0;
				n.push({
					position: e,
					type: o,
					...void 0 !== a ? { leader: a } : {}
				});
			}
			return n;
		}(e);
		w.length > 0 && (n.tabs = w);
		const v = Hn(e, "pageBreakBefore");
		void 0 !== v && (n.pageBreakBefore = v);
		const y = Hn(e, "keepNext");
		void 0 !== y && (n.keepWithNext = y);
		const x = Hn(e, "keepLines");
		void 0 !== x && (n.keepLinesTogether = x);
		const k = Hn(e, "widowControl");
		void 0 !== k && (n.widowControl = k);
		const S = Hn(e, "mirrorIndents");
		void 0 !== S && (n.mirrorIndents = S);
		const N = Ln(e, Cn, "pBdr");
		if (N) {
			const { borderTop: e, borderRight: t, borderBottom: r, borderLeft: o, borderBetween: i, borderBar: a } = oo(N);
			e && (n.borderTop = e), t && (n.borderRight = t), r && (n.borderBottom = r), o && (n.borderLeft = o), i && (n.borderBetween = i), a && (n.borderBar = a);
		}
		const E = lo(Ln(e, Cn, "shd"), t);
		E && (n.shading = E);
		const I = Dn(Bn(Ln(e, Cn, "textDirection"), "val"));
		I && (n.textDirection = I);
		const T = Bn(Ln(e, Cn, "outlineLvl"), "val");
		if (null != T && /^[0-9]$/.test(T.trim())) {
			const e = Number(T);
			Number.isInteger(e) && e >= 0 && e <= 9 && (n.outlineLevel = e);
		}
		const C = Hn(e, "suppressLineNumbers");
		void 0 !== C && (n.suppressLineNumbers = C);
		const $ = Hn(e, "suppressAutoHyphens");
		void 0 !== $ && (n.suppressAutoHyphens = $);
		const A = Hn(e, "bidi");
		void 0 !== A && (n.bidi = A);
		const _ = Hn(e, "kinsoku");
		void 0 !== _ && (n.kinsoku = _);
		const P = Hn(e, "wordWrap");
		void 0 !== P && (n.wordWrap = P);
		const R = Hn(e, "overflowPunct");
		void 0 !== R && (n.overflowPunct = R);
		const M = Hn(e, "topLinePunct");
		void 0 !== M && (n.topLinePunct = M);
		const D = Hn(e, "autoSpaceDE");
		void 0 !== D && (n.autoSpaceDE = D);
		const L = Hn(e, "autoSpaceDN");
		void 0 !== L && (n.autoSpaceDN = L);
		const O = Hn(e, "adjustRightInd");
		void 0 !== O && (n.adjustRightInd = O);
		const F = Bn(Ln(e, Cn, "textAlignment"), "val");
		"auto" !== F && "top" !== F && "center" !== F && "baseline" !== F && "bottom" !== F || (n.textAlignment = F);
		const B = Bn(Ln(e, Cn, "textboxTightWrap"), "val");
		"none" !== B && "allLines" !== B && "firstLineOnly" !== B && "firstLastLine" !== B || (n.textboxTightWrap = B);
		const U = Bn(Ln(e, Cn, "divId"), "val");
		if (null !== U) {
			const e = Number(U);
			Number.isFinite(e) && e >= 0 && (n.divId = Math.floor(e));
		}
		const z = bo(e);
		z && (n.conditionalStyle = z);
		const j = Ln(e, Cn, "framePr");
		if (j) {
			const e = Bn(j, "dropCap");
			e && "none" !== e || (n.framePrXml = new b.XMLSerializer().serializeToString(j));
		}
		const H = Ln(e, Cn, "pPrChange"), q = jr(H), W = Ln(H, Cn, "pPr");
		return q && W && (n.propertyRevision = {
			...q,
			type: "property",
			previous: _o(W, t) ?? {}
		}), ao(n);
	}
	const Po = {
		width: 816,
		height: 1056,
		orientation: "portrait",
		margins: {
			top: 96,
			right: 96,
			bottom: 96,
			left: 96,
			header: 48,
			footer: 48,
			gutter: 0
		}
	};
	function Ro(e) {
		return "1" === e || "true" === e || "on" === e;
	}
	function Mo(e) {
		const t = Ln(e, Cn, "cols");
		if (!t) return;
		const n = Number.parseInt(Bn(t, "num") ?? "1", 10);
		if (!Number.isFinite(n) || n <= 1) return;
		const r = ur(Bn(t, "space"), 0), o = Bn(t, "sep"), i = Bn(t, "equalWidth"), a = Rn(t, Cn, "col").map((e) => ({
			width: ur(Bn(e, "w"), 0),
			space: ur(Bn(e, "space"), r)
		})), s = null == i || Ro(i);
		return {
			count: n,
			space: r,
			...Ro(o) ? { separator: !0 } : {},
			...s ? {} : { equalWidth: !1 },
			...!s && a.length > 0 ? { columns: a } : {}
		};
	}
	function Do(e) {
		const t = Ln(e, Cn, "pgSz"), n = Ln(e, Cn, "pgMar"), r = Mo(e), i = Ln(Ln(e, Cn, "pgBorders"), Cn, "top"), a = Bn(i, "val"), s = Bn(i, "color"), l = Number.parseInt(Bn(i, "sz") ?? "0", 10), c = a && s && "nil" !== a ? {
			style: "double" === a || "dashed" === a || "dotted" === a ? a : "single",
			color: `#${s.replace(/^#/, "")}`,
			width: Number.isFinite(l) && l > 0 ? l / 8 : 1,
			distance: Number(Bn(i, "space") ?? 0)
		} : void 0;
		let u;
		if (t || n || r) {
			const e = ur(Bn(t, "w"), 816), o = ur(Bn(t, "h"), 1056), i = Bn(t, "orient");
			u = {
				width: e,
				height: o,
				orientation: "landscape" === i ? "landscape" : "portrait" === i ? "portrait" : e > o ? "landscape" : "portrait",
				margins: {
					top: dr(Bn(n, "top"), 96),
					right: dr(Bn(n, "right"), 96),
					bottom: dr(Bn(n, "bottom"), 96),
					left: dr(Bn(n, "left"), 96),
					header: dr(Bn(n, "header"), 48),
					footer: dr(Bn(n, "footer"), 48),
					gutter: dr(Bn(n, "gutter"), 0)
				},
				...r ? { columns: r } : {}
			};
		}
		const d = (t) => {
			const n = {};
			for (const r of Rn(e, Cn, t)) {
				const e = r.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", "type") || "default";
				if ("default" !== e && "first" !== e && "even" !== e) continue;
				const t = r.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
				t && (n[e] = t);
			}
			return n;
		}, p = d("headerReference"), f = d("footerReference"), h = Ln(e, Cn, "docGrid"), m = Bn(h, "type"), g = ur(Bn(h, "linePitch"), NaN), w = Bn(Ln(e, Cn, "type"), "val"), b = "continuous" === w || "nextPage" === w || "evenPage" === w || "oddPage" === w || "nextColumn" === w ? w : void 0, v = Ln(e, Cn, "pgNumType");
		let y;
		if (v) {
			const e = Bn(v, "start"), t = null !== e ? Number.parseInt(e, 10) : void 0, n = Bn(v, "fmt") ?? void 0, r = Bn(v, "chapStyle") ?? void 0, o = Bn(v, "chapSep") ?? void 0;
			(void 0 !== t && Number.isFinite(t) || n || r || o) && (y = {
				...void 0 !== t && Number.isFinite(t) ? { start: t } : {},
				...n ? { format: n } : {},
				...r ? { chapterStyle: r } : {},
				...o ? { chapterSeparator: o } : {}
			});
		}
		const x = Ln(e, Cn, "endnotePr"), k = "sectEnd" === (x ? Bn(Ln(x, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "pos"), "val") : null) ? "sectEnd" : void 0, S = Ln(e, Cn, "lnNumType");
		let N;
		if (S) {
			const e = Number.parseInt(Bn(S, "countBy") ?? "1", 10), t = Number.parseInt(Bn(S, "start") ?? "0", 10), n = ur(Bn(S, "distance"), NaN), r = Bn(S, "restart");
			N = {
				countBy: Number.isFinite(e) && e > 0 ? e : 1,
				start: Number.isFinite(t) && t >= 0 ? t : 0,
				...Number.isFinite(n) ? { distance: n } : {},
				restart: "continuous" === r || "newSection" === r ? r : "newPage"
			};
		}
		const E = Bn(Ln(e, Cn, "vAlign"), "val"), I = "center" === E || "both" === E || "bottom" === E ? E : void 0, T = Hn(e, "bidi"), C = Ln(e, Cn, "sectPrChange"), $ = jr(C), A = Ln(C, Cn, "sectPr"), _ = $ && A ? {
			...$,
			type: "property",
			previous: (P = Do(A), R = u, {
				pageSettings: P.pageSettings ?? R ?? Po,
				...P.pageBorder ? { pageBorder: P.pageBorder } : {},
				...P.pageNumbering ? { pageNumbering: P.pageNumbering } : {},
				...P.verticalAlignment ? { verticalAlignment: P.verticalAlignment } : {},
				...void 0 !== P.bidi ? { bidi: P.bidi } : {},
				...P.breakType ? { breakType: P.breakType } : {}
			})
		} : void 0;
		var P, R;
		return {
			pageSettings: u,
			...c ? { pageBorder: c } : {},
			headerRIds: p,
			footerRIds: f,
			docGridLinePitchPx: Number.isFinite(g) && g > 0 ? g : void 0,
			docGridMode: "lines" === m || "linesAndChars" === m ? "explicit" : void 0,
			docGridType: m,
			breakType: b,
			pageNumbering: y,
			lineNumbering: N,
			endnotePosition: k,
			verticalAlignment: I,
			bidi: T,
			propertyRevision: _
		};
	}
	function Lo(e) {
		if (!e) return;
		const t = Ln(e, Cn, "sectPr");
		if (!t) return;
		const n = Ln(t, Cn, "pgSz"), r = Ln(t, Cn, "pgMar"), o = Mo(t);
		if (!n && !r && !o) return;
		const i = ur(Bn(n, "w"), 816), a = ur(Bn(n, "h"), 1056), s = Bn(n, "orient");
		return {
			width: i,
			height: a,
			orientation: "landscape" === s ? "landscape" : "portrait" === s ? "portrait" : i > a ? "landscape" : "portrait",
			margins: {
				top: dr(Bn(r, "top"), 96),
				right: dr(Bn(r, "right"), 96),
				bottom: dr(Bn(r, "bottom"), 96),
				left: dr(Bn(r, "left"), 96),
				header: dr(Bn(r, "header"), 48),
				footer: dr(Bn(r, "footer"), 48),
				gutter: dr(Bn(r, "gutter"), 0)
			},
			...o ? { columns: o } : {}
		};
	}
	function Oo(e, t, n, r, o) {
		if (t && n) for (const i of e) {
			if ("paragraph" === i.type) {
				const e = i.style?.styleId && /heading/i.test(i.style.styleId);
				void 0 !== i.style?.lineHeight && (1.1 !== i.style.lineHeight || "auto" !== (i.style.lineRule ?? "auto")) || !1 === i.style?.snapToGrid || e || (i.style = {
					...i.style ?? {},
					lineGridPitch: t,
					lineGridType: r
				});
				continue;
			}
			if (o.adjustLineHeightInTable) for (const e of i.rows) for (const i of e.cells) Oo(i.blocks, t, n, r, o);
		}
	}
	function Fo(e) {
		const t = e[0];
		return e.every((e) => {
			return !(e.bookmark || e.comment || e.opaque || e.image || e.textBox || e.math || e.sym || e.footnoteReference || e.endnoteReference || e.revision || e.revisionRangeMarker || e.sdtWrappers?.length || e.field || e.fieldChar || void 0 !== e.fieldInstruction || e.styles?.link || (n = t?.styles, r = e.styles, JSON.stringify(n ?? null) !== JSON.stringify(r ?? null)));
			var n, r;
		});
	}
	function Bo(e) {
		const t = [], n = /* @__PURE__ */ new Set(), r = e.roots.map((e) => ({
			id: e,
			depth: 0,
			parentId: void 0
		})).reverse();
		for (; r.length;) {
			const { id: o, depth: i, parentId: a } = r.pop(), s = e.nodes.get(o);
			if (!s || s.id !== o || s.parentId !== a || n.has(o)) throw Error("Invalid SmartArt tree");
			n.add(o), t.push({
				node: s,
				depth: i
			});
			for (let e = s.children.length - 1; e >= 0; e--) r.push({
				id: s.children[e],
				depth: i + 1,
				parentId: o
			});
		}
		if (n.size !== e.nodes.size) throw Error("Disconnected SmartArt tree");
		return t;
	}
	const Uo = {
		blue: {
			fill: "#4472c4",
			stroke: "#264478",
			text: "#ffffff"
		},
		teal: {
			fill: "#087e83",
			stroke: "#075457",
			text: "#ffffff"
		},
		green: {
			fill: "#387240",
			stroke: "#224b29",
			text: "#ffffff"
		},
		purple: {
			fill: "#7855a0",
			stroke: "#50376d",
			text: "#ffffff"
		},
		rust: {
			fill: "#a34826",
			stroke: "#713019",
			text: "#ffffff"
		},
		slate: {
			fill: "#475569",
			stroke: "#293548",
			text: "#ffffff"
		}
	};
	function zo(e) {
		return Uo[e ?? "blue"];
	}
	const jo = "http://schemas.openxmlformats.org/drawingml/2006/diagram", Ho = "http://schemas.openxmlformats.org/drawingml/2006/main", qo = "http://schemas.microsoft.com/office/drawing/2008/diagram", Wo = "urn:oasis-editor:smartart:style", Xo = "urn:oasis-editor:smartart:colors";
	function Vo(e) {
		if (void 0 === e || "blue" === e) return Xo;
		if (!function(e) {
			return "string" == typeof e && Object.hasOwn(Uo, e);
		}(e)) throw Error("Unsupported SmartArt palette");
		return Xo + ":" + e;
	}
	function Go(e, t, n) {
		return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><dgm:${e} xmlns:dgm="${jo}" xmlns:a="${Ho}"${t}>${n}</dgm:${e}>`;
	}
	function Zo(e) {
		return Array.from(e).filter((e) => {
			const t = e.codePointAt(0);
			return 9 === t || 10 === t || 13 === t || t >= 32 && t <= 55295 || t >= 57344 && t <= 65533 || t >= 65536 && t <= 1114111;
		}).join("").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
	}
	function Yo(e) {
		if (![
			"orgChart",
			"process",
			"cycle",
			"list",
			"hierarchy",
			"relationship",
			"matrix",
			"pyramid",
			"unknown"
		].includes(e)) throw new Error("Unsupported SmartArt layout");
		return "urn:oasis-editor:smartart:" + e;
	}
	function Jo(e) {
		return Qo(e).xml;
	}
	function Qo(e, t) {
		if (e.nodes.size > 1e3) throw new Error("SmartArt node limit exceeded");
		const n = /* @__PURE__ */ new Map();
		let r = 1;
		if (t) for (const { node: p } of Bo(e)) n.set(p.id, r++);
		else for (const p of e.nodes.keys()) n.set(p, r++);
		const o = /* @__PURE__ */ new Set(), i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Map(), s = [], l = [], c = [`<dgm:pt modelId="0" type="doc"><dgm:prSet loTypeId="${Yo(e.layout)}" qsTypeId="${Wo}" csTypeId="${Vo(e.palette)}"/></dgm:pt>`];
		function u(a, s, d) {
			const p = e.nodes.get(a), f = n.get(a);
			if (!p || void 0 === f || p.id !== a || o.has(a) || p.parentId !== s) throw new Error("Invalid SmartArt tree");
			o.add(a);
			const h = void 0 === s ? 0 : n.get(s), m = void 0 === p.text || t && "" === p.text ? "" : p.text.split(/\r\n|\r|\n/).map((e) => `<a:p><a:r><a:t>${Zo(e)}</a:t></a:r></a:p>`).join("");
			c.push(`<dgm:pt modelId="${f}" type="node">${p.isPlaceholder ? "<dgm:prSet phldr=\"1\"/>" : ""}<dgm:spPr/><dgm:t><a:bodyPr/><a:lstStyle/>${m || "<a:p/>"}</dgm:t></dgm:pt>`);
			const g = r++;
			let w = "";
			if (t) {
				const e = r++, t = r++;
				i.set(a, {
					parTrans: e,
					sibTrans: t
				}), c.push(`<dgm:pt modelId="${e}" type="parTrans" cxnId="${g}"/>`, `<dgm:pt modelId="${t}" type="sibTrans" cxnId="${g}"/>`), w = ` parTransId="${e}" sibTransId="${t}"`;
			}
			l.push(`<dgm:cxn modelId="${g}" type="parOf" srcId="${h}" destId="${f}" srcOrd="${d}" destOrd="0"${w}/>`), p.children.forEach((e, t) => u(e, a, t));
		}
		if (e.roots.forEach((e, t) => u(e, void 0, t)), o.size !== e.nodes.size) throw new Error("Disconnected SmartArt tree");
		let d = "";
		if (t) {
			const o = Yo(e.layout), u = r++, p = (e, t, n, i = "") => {
				c.push(`<dgm:pt modelId="${e}" type="pres"><dgm:prSet presAssocID="${t}" presName="${n}"${i}/></dgm:pt>`), l.push(`<dgm:cxn modelId="${r++}" type="presOf" srcId="${t}" destId="${e}" srcOrd="0" destOrd="0" presId="${o}"/>`);
			};
			p(u, 0, "diagram");
			let f = 0;
			const h = (e) => {
				l.push(`<dgm:cxn modelId="${r++}" type="presParOf" srcId="${u}" destId="${e}" srcOrd="${f++}" destOrd="0" presId="${o}"/>`);
			};
			for (const e of t.scene.connectors) {
				const t = i.get(e.targetId)?.[e.transition];
				if (void 0 === t) throw Error("Missing connector transition");
				const n = r++;
				p(n, t, e.transition), h(n), s.push(n);
			}
			for (const [e, i] of t.scene.nodes.entries()) {
				const o = n.get(i.id);
				if (void 0 === o || a.has(i.id)) throw Error("Invalid presentation node");
				const s = r++;
				p(s, o, "node", ` presStyleLbl="node" presStyleIdx="${e}" presStyleCnt="${t.scene.nodes.length}"`), h(s), a.set(i.id, s);
			}
			if (a.size !== e.nodes.size) throw Error("Incomplete presentation model");
			d = `<dgm:extLst><a:ext uri="${qo}"><dsp:dataModelExt xmlns:dsp="${qo}" relId="${t.relationshipId}" minVer="${jo}"/></a:ext></dgm:extLst>`;
		}
		return {
			xml: Go("dataModel", "", `<dgm:ptLst>${c.join("")}</dgm:ptLst><dgm:cxnLst>${l.join("")}</dgm:cxnLst><dgm:bg/><dgm:whole/>${d}`),
			nodeIds: a,
			connectorIds: s
		};
	}
	const Ko = "http://schemas.openxmlformats.org/wordprocessingml/2006/main", ei = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", ti = "http://schemas.openxmlformats.org/drawingml/2006/main", ni = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", ri = "http://schemas.openxmlformats.org/markup-compatibility/2006", oi = "http://www.w3.org/2000/xmlns/", ii = "urn:schemas-microsoft-com:office:office", ai = "urn:schemas-microsoft-com:vml", si = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape", li = "http://schemas.openxmlformats.org/drawingml/2006/chart", ci = "http://schemas.microsoft.com/office/drawing/2014/chartex", ui = "http://schemas.openxmlformats.org/drawingml/2006/diagram", di = (e) => Array.from(e.childNodes).filter((e) => 1 === e.nodeType), pi = (e, t, n) => Array.from(e.getElementsByTagNameNS(t, n)), fi = (e, t, n) => e.namespaceURI === t && e.localName === n, hi = (e, t) => e < t ? -1 : e > t ? 1 : 0, mi = (e, t) => Object.hasOwn(e, t);
	function gi(e) {
		if (fi(e, Ko, "object")) return "embedded";
		if (fi(e, Ko, "pict")) return pi(e, ii, "OLEObject").length ? "embedded" : pi(e, ai, "imagedata").length ? void 0 : "vml";
		if (!fi(e, Ko, "drawing")) return;
		const t = pi(e, ti, "graphicData");
		if (!t.length) return "drawing";
		for (const n of t) {
			const e = n.getAttribute("uri");
			if (e === li || e === ci || pi(n, li, "chart").length || pi(n, ci, "chart").length) return "chart";
			if (e === ui || pi(n, ui, "relIds").length) return "diagram";
			if (e && /ink/i.test(e)) return "ink";
			if ("http://schemas.openxmlformats.org/drawingml/2006/picture" !== e && e !== si) return "drawing";
		}
	}
	function wi(e) {
		const t = [], n = [e];
		for (; n.length;) {
			const e = n.pop();
			for (const n of Array.from(e.attributes)) (n.namespaceURI === ni || "http://purl.oclc.org/ooxml/officeDocument/relationships" === n.namespaceURI || n.namespaceURI === ii && "relid" === n.localName) && n.value && t.push(n.value);
			n.push(...di(e));
		}
		return [...new Set(t)].sort(hi);
	}
	function bi(e, t) {
		const n = t ? "xmlns:" + t : "xmlns";
		for (let r = e; r; r = 1 === r.parentNode?.nodeType ? r.parentNode : null) if (r.hasAttribute(n)) return r.getAttribute(n) ?? "";
		return "xml" === t ? "http://www.w3.org/XML/1998/namespace" : "";
	}
	function vi(e) {
		const t = Array.from(e.attributes).filter((e) => e.namespaceURI !== oi && "xmlns" !== e.name && "xmlns" !== e.prefix).map((t) => {
			const n = t.namespaceURI === ri || fi(e, ri, "Choice") && "Requires" === t.localName ? t.value.trim().split(/\s+/).filter(Boolean).map((t) => [t, bi(e, t.split(":")[0])]) : void 0;
			return [
				t.namespaceURI ?? "",
				t.localName ?? t.name,
				t.value,
				n
			];
		}).sort((e, t) => hi(JSON.stringify(e), JSON.stringify(t)));
		return [
			e.namespaceURI ?? "",
			e.localName,
			t,
			Array.from(e.childNodes).map((e) => 1 === e.nodeType ? vi(e) : [e.nodeType, e.nodeValue])
		];
	}
	function yi(e) {
		const t = e.cloneNode(!0), n = /* @__PURE__ */ new Map();
		for (let r = e; r; r = 1 === r.parentNode?.nodeType ? r.parentNode : null) for (const e of Array.from(r.attributes)) e.namespaceURI !== oi && "xmlns" !== e.name && "xmlns" !== e.prefix || n.has(e.name) || n.set(e.name, e.value);
		for (const [r, o] of n) t.hasAttribute(r) || t.setAttributeNS(oi, r, o);
		return new b.XMLSerializer().serializeToString(t);
	}
	function xi(e) {
		const t = pi(e, ei, "anchor")[0] ?? pi(e, ei, "inline")[0];
		if (!t) return;
		const n = di(t).find((e) => fi(e, ei, "extent")), r = (e) => {
			const t = n?.getAttribute(e), r = t ? Number(t) : NaN;
			return Number.isSafeInteger(r) && r > 0 ? r : void 0;
		}, o = di(t).find((e) => e.namespaceURI === ei && e.localName?.startsWith("wrap"))?.localName;
		return {
			placement: "anchor" === t.localName ? "anchor" : "inline",
			widthEmu: r("cx"),
			heightEmu: r("cy"),
			wrap: o ?? void 0,
			relativeHeight: t.getAttribute("relativeHeight") || void 0
		};
	}
	function ki(e, t, n) {
		const r = [], o = [], i = /* @__PURE__ */ new Set(), a = /* @__PURE__ */ new Set(), s = n.map((e) => ({
			ownerPath: t,
			id: e
		})), l = (e, t, n, r) => o.push({
			level: "error",
			code: e,
			message: t,
			partPath: n,
			relationshipId: r
		});
		for (let u = 0; u < s.length; u++) {
			const t = s[u], n = JSON.stringify([t.ownerPath, t.id]);
			if (a.has(n)) continue;
			a.add(n);
			const d = ((mi(e.parts, t.ownerPath) ? e.parts[t.ownerPath] : void 0)?.relationships ?? []).filter((e) => e.id === t.id);
			if (1 !== d.length) {
				l(d.length ? "opaque-relationship-ambiguous" : "opaque-relationship-missing", "Cannot resolve unique opaque object relationship.", t.ownerPath, t.id);
				continue;
			}
			const p = d[0], f = p.targetMode ?? "Internal";
			if (r.push({
				ownerPath: t.ownerPath,
				relationshipId: p.id,
				type: p.type,
				target: p.target,
				targetMode: f,
				resolvedTarget: p.resolvedTarget
			}), "External" === f) continue;
			if (!p.resolvedTarget || !mi(e.parts, p.resolvedTarget)) {
				l("opaque-target-missing", "Opaque object internal target is absent or unsafe.", t.ownerPath, t.id);
				continue;
			}
			const h = p.resolvedTarget;
			if (i.has(h)) continue;
			i.add(h);
			const m = e.parts[h];
			if (p.type === ni + "/diagramData" && "xml" === m.kind && m.data.includes("http://schemas.microsoft.com/office/drawing/2008/diagram")) try {
				if (m.data.length > 4e6 || /<!\s*(?:DOCTYPE|ENTITY)\b/i.test(m.data)) throw Error("Unsafe diagram data XML");
				const n = new b.DOMParser({ onError: () => {
					throw Error("Invalid diagram data XML");
				} }).parseFromString(m.data, "application/xml"), r = Array.from(n.getElementsByTagNameNS(qo, "dataModelExt"));
				if (r.length > 1) throw Error("Ambiguous diagram cache extension");
				const i = r[0]?.getAttribute("relId");
				if (i) {
					const n = [t.ownerPath, h].filter((e, t, n) => n.indexOf(e) === t).flatMap((t) => (e.parts[t]?.relationships ?? []).filter((e) => e.id === i).map((e) => ({
						path: t,
						rel: e
					})));
					if (n.length) if (1 !== n.length) l("opaque-diagram-cache-relationship", "Diagram drawing cache relationship ambiguous.", t.ownerPath, i);
					else {
						const { path: t, rel: r } = n[0], o = r.resolvedTarget && mi(e.parts, r.resolvedTarget) && e.parts[r.resolvedTarget];
						"http://schemas.microsoft.com/office/2007/relationships/diagramDrawing" === r.type && "External" !== r.targetMode && o && "application/vnd.ms-office.drawingml.diagramDrawing+xml" === o.contentType && "xml" === o.kind ? s.push({
							ownerPath: t,
							id: i
						}) : l("opaque-diagram-cache-target", "Diagram drawing cache target is not a qualified internal part.", t, i);
					}
					else o.push({
						level: "warning",
						code: "opaque-diagram-cache-absent",
						message: "Optional diagram drawing cache is not present.",
						partPath: t.ownerPath,
						relationshipId: i
					});
				}
			} catch (c) {
				l("opaque-diagram-cache-invalid", c instanceof Error ? c.message : "Invalid diagram cache extension.", h, t.id);
			}
			for (const r of e.parts[h].relationships ?? []) s.push({
				ownerPath: h,
				id: r.id
			});
		}
		return {
			edges: r.sort((e, t) => hi(JSON.stringify([e.ownerPath, e.relationshipId]), JSON.stringify([t.ownerPath, t.relationshipId]))),
			partPaths: [...i].sort(hi),
			issues: o
		};
	}
	function Si(e, t) {
		if (t === e.mainDocumentPart) return !0;
		const n = e.parts[t]?.contentType ?? "";
		return /wordprocessingml\.(?:header|footer|footnotes|endnotes|comments|document\.glossary)\+xml$/.test(n);
	}
	function Ni(e) {
		const t = di(e);
		return fi(e, ri, "AlternateContent") && t.filter((e) => fi(e, ri, "Choice")).some((e) => pi(e, ti, "graphicData").some((e) => e.getAttribute("uri") === si && pi(e, si, "wsp").length > 0 && pi(e, Ko, "txbxContent").length > 0)) ? t.filter((e) => {
			if (!fi(e, ri, "Fallback")) return !0;
			const t = di(e);
			if (1 !== t.length || !fi(t[0], Ko, "pict")) return !0;
			const n = t[0];
			return !(pi(n, ai, "textbox").length > 0 && pi(n, Ko, "txbxContent").length > 0 && 0 === pi(n, ii, "OLEObject").length && 0 === pi(n, Ko, "object").length && 0 === pi(n, Ko, "drawing").length);
		}) : t;
	}
	function Ei(e) {
		return fi(e, ri, "AlternateContent") ? Ni(e).flatMap((e) => [
			"drawing",
			"pict",
			"object"
		].flatMap((t) => pi(e, Ko, t))).map(gi).find((e) => void 0 !== e) : gi(e);
	}
	function Ii(e) {
		const t = Ei(e);
		if (!t) return;
		const n = xi(e), r = (e, t) => void 0 === e ? t : Math.max(1, Math.min(4096, e / 9525));
		return {
			objectKind: t,
			fragmentXml: yi(e),
			signature: JSON.stringify(vi(e)),
			relationshipIds: wi(e),
			width: r(n?.widthEmu, 180),
			height: r(n?.heightEmu, 90),
			placement: n?.placement
		};
	}
	function Ti(e) {
		const t = [], n = [];
		for (const o of Object.keys(e.parts).sort(hi)) {
			const i = e.parts[o];
			if (Si(e, o) && "xml" === i.kind && /<(?:[\w.-]+:)?(?:drawing|pict|object)(?=[\s/>])/.test(i.data)) try {
				if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(i.data)) throw Error("DTD/entity declaration unsupported");
				const r = new b.DOMParser().parseFromString(i.data, "application/xml").documentElement;
				if (!r) throw Error("Missing story root");
				const a = [r];
				let s = 0;
				for (; a.length;) {
					const r = a.pop(), i = Ei(r);
					if (!i) {
						a.push(...Ni(r).reverse());
						continue;
					}
					const l = wi(r), c = ki(e, o, l), u = {
						kind: i,
						ownerPath: o,
						ordinal: s++,
						fragmentXml: yi(r),
						signature: JSON.stringify(vi(r)),
						geometry: xi(r),
						relationshipIds: l,
						...c
					};
					t.push(u), n.push({
						level: "warning",
						code: "opaque-object-not-editable",
						partPath: o,
						message: "Unsupported " + i + " object retained in the source inventory; editable projection and preservation after mutation are not guaranteed."
					}, ...c.issues);
				}
			} catch (r) {
				n.push({
					level: "error",
					code: "opaque-scan-failed",
					partPath: o,
					message: r instanceof Error ? r.message : String(r)
				});
			}
		}
		return {
			objects: t,
			diagnostics: n
		};
	}
	var Ci = class extends Error {
		diagnostics;
		constructor(e) {
			super("DOCX export blocked: opaque object preservation could not be established (" + e.length + " diagnostics)."), this.diagnostics = e, this.name = "OpaqueObjectPreservationError";
		}
	};
	const $i = {
		decimal: "decimal",
		roman: "lowerRoman",
		ROMAN: "upperRoman",
		alphabetic: "lowerLetter",
		ALPHABETIC: "upperLetter",
		Ordinal: "ordinal"
	}, Ai = new Map(Object.keys($i).map((e) => [$i[e], e]));
	function _i(e) {
		if (!e) return;
		if ("ARABIC" === e.toUpperCase()) return "decimal";
		const t = function(e) {
			if (e) {
				if ("ARABIC" === e.toUpperCase()) return "decimal";
				switch (e) {
					case "roman": return "lowerRoman";
					case "ROMAN": return "upperRoman";
					case "alphabetic": return "lowerLetter";
					case "ALPHABETIC": return "upperLetter";
					case "Ordinal": return "ordinal";
					default: return;
				}
			}
		}(e);
		return t ? Ai.get(t) : void 0;
	}
	function Pi(e, t) {
		return pn(e, t ? $i[t] : "decimal", "en-US");
	}
	const Ri = (e) => /\s/u.test(e);
	function Mi(e) {
		const t = [], n = (n) => ({
			raw: e,
			command: null,
			tokens: t,
			error: n
		});
		if (e.length > 65536) return n("length-limit");
		let r = 0;
		for (; r < e.length;) {
			if (Ri(e[r])) {
				r++;
				continue;
			}
			if (t.length >= 4096) return n("token-limit");
			const o = r;
			let i = "word", a = "";
			if ("\"" === e[r]) {
				i = "quoted", r++;
				let t = !1;
				for (; r < e.length;) {
					const n = e[r++];
					if ("\"" === n) {
						t = !0;
						break;
					}
					"\\" !== n || "\"" !== e[r] && "\\" !== e[r] ? a += n : a += e[r++];
				}
				if (!t) return n("unterminated-quote");
				if (r < e.length && !Ri(e[r]) && "\\" !== e[r]) return n("adjacent-quote");
			} else if ("\\" === e[r]) {
				i = "switch", r++;
				const t = e[r];
				if (!t || !/[A-Za-z*@#!]/.test(t)) return n("invalid-switch");
				if (r++, a = t, r < e.length && !Ri(e[r]) && "\"" !== e[r] && "\\" !== e[r]) for (; r < e.length && !Ri(e[r]) && "\"" !== e[r] && "\\" !== e[r];) a += e[r++];
			} else {
				for (; r < e.length && !Ri(e[r]) && "\\" !== e[r] && "\"" !== e[r];) r++;
				if ("\"" === e[r]) return n("adjacent-quote");
				a = e.slice(o, r);
			}
			t.push({
				kind: i,
				raw: e.slice(o, r),
				value: a,
				start: o,
				end: r
			});
		}
		const o = t[0];
		return o && "word" === o.kind && /^(?:[A-Za-z][A-Za-z0-9]*|=)$/.test(o.value) ? {
			raw: e,
			command: o.value.toUpperCase(),
			tokens: t
		} : n("missing-command");
	}
	function Di(e) {
		const t = Mi(e);
		if (t.error) return;
		const n = t.tokens.slice(1), r = t.command;
		if ("PAGE" === r || "NUMPAGES" === r) {
			if (!n.length) return { type: r };
			if (2 !== n.length || "switch" !== n[0].kind || "*" !== n[0].value || "word" !== n[1].kind) return;
			const e = _i(n[1].value);
			return e ? {
				type: r,
				format: e
			} : void 0;
		}
		if ("DATE" === r) {
			if (!n.length) return { type: r };
			if (2 !== n.length || "switch" !== n[0].kind || "@" !== n[0].value || "quoted" !== n[1].kind) return;
			const e = n[1].value;
			if (!e || /["\\]/.test(e)) return;
			return {
				type: r,
				dateFormat: e
			};
		}
		if ("REF" === r || "PAGEREF" === r) {
			const e = n[0];
			if (!e || "switch" === e.kind || !e.value || /["\\]/.test(e.value)) return;
			if (1 !== n.length && (2 !== n.length || "switch" !== n[1].kind || "h" !== n[1].value.toLowerCase())) return;
			return {
				type: r,
				bookmark: e.value
			};
		}
	}
	const Li = "http://schemas.openxmlformats.org/wordprocessingml/2006/main", Oi = /* @__PURE__ */ new Set([
		"name",
		"enabled",
		"calcOnExit",
		"textInput",
		"checkBox",
		"ddList",
		"helpText",
		"statusText",
		"entryMacro",
		"exitMacro"
	]);
	function Fi(e, t) {
		const n = [];
		for (let r = 0; r < e.childNodes.length; r++) {
			const o = e.childNodes.item(r);
			1 === o?.nodeType && o.localName === t && o.namespaceURI === Li && n.push(o);
		}
		return n;
	}
	function Bi(e, t) {
		return Fi(e, t)[0];
	}
	function Ui(e, t) {
		return e.getAttributeNS(Li, t) || e.getAttribute(`w:${t}`) || void 0;
	}
	function zi(e, t) {
		if (!e) return t;
		const n = Ui(e, "val");
		return void 0 === n ? t : ![
			"0",
			"false",
			"off",
			"no"
		].includes(n.toLowerCase()) && (!![
			"1",
			"true",
			"on",
			"yes"
		].includes(n.toLowerCase()) || t);
	}
	const ji = (e, t) => null == e ? void 0 : e.length <= t && ![...e].some((e) => e.charCodeAt(0) < 32 || 127 === e.charCodeAt(0)) ? e : void 0;
	function Hi(e) {
		for (let f = 0; f < e.childNodes.length; f++) {
			const t = e.childNodes.item(f);
			if (1 === t?.nodeType && (!Oi.has(t.localName ?? "") || t.namespaceURI !== Li)) return;
		}
		const t = Bi(e, "name"), n = ji(t ? Ui(t, "val") : void 0, 64);
		if (!n || !/^[A-Za-z_][A-Za-z0-9_ ]{0,63}$/.test(n)) return;
		const r = Bi(e, "textInput"), o = Bi(e, "checkBox"), i = Bi(e, "ddList");
		if (1 !== [
			r,
			o,
			i
		].filter(Boolean).length) return;
		const a = {
			name: n,
			control: r ? "text" : o ? "checkBox" : "dropDown",
			value: "",
			enabled: zi(Bi(e, "enabled"), !0),
			calcOnExit: zi(Bi(e, "calcOnExit"), !1)
		};
		if (r) {
			const e = Bi(r, "maxLength"), t = Ui(r, "maxLength") ?? (e ? Ui(e, "val") : void 0), n = void 0 === t ? void 0 : Number(t);
			if (void 0 !== n && (!Number.isSafeInteger(n) || n < 0 || n > 32767)) return;
			const o = Bi(r, "default"), i = ji(o ? Ui(o, "val") : void 0, 255);
			a.textInput = {
				...void 0 !== i ? { default: i } : {},
				...void 0 !== ji(Ui(r, "format"), 32) ? { format: Ui(r, "format") } : {},
				...void 0 !== n ? { maxLength: n } : {},
				...void 0 !== ji(Ui(r, "type"), 32) ? { type: Ui(r, "type") } : {}
			}, a.value = i ?? "";
		} else if (o) {
			const e = zi(Bi(o, "checked"), !1), t = zi(Bi(o, "default"), !1), n = Bi(o, "size"), r = n ? Ui(n, "val") : void 0, i = void 0 === r ? void 0 : Number(r);
			if (void 0 !== i && (!Number.isSafeInteger(i) || i < 2 || i > 3168)) return;
			a.checkBox = {
				checked: e,
				default: t,
				...void 0 !== i ? { size: i } : {},
				...Bi(o, "sizeAuto") ? { sizeAuto: !0 } : {}
			}, a.value = e ? "x" : "";
		} else {
			const e = Fi(i, "listEntry").map((e) => ji(Ui(e, "val"), 255));
			if (e.some((e) => void 0 === e) || e.length > 25) return;
			const t = Bi(i, "defaultResult"), n = ji(Ui(i, "defaultResult") ?? (t ? Ui(t, "val") : void 0), 255);
			a.ddList = {
				...void 0 !== n ? { defaultResult: n } : {},
				listEntries: e
			}, a.value = n ?? "";
		}
		const s = Bi(e, "helpText"), l = Bi(e, "statusText"), c = ji(s ? Ui(s, "val") : void 0, 255), u = ji(l ? Ui(l, "val") : void 0, 138), d = ji(Bi(e, "entryMacro")?.textContent ?? void 0, 32), p = ji(Bi(e, "exitMacro")?.textContent ?? void 0, 32);
		return void 0 !== c && (a.helpText = c), void 0 !== u && (a.statusText = u), void 0 !== d && (a.entryMacro = d), void 0 !== p && (a.exitMacro = p), a;
	}
	const qi = (e, t) => t ? `<w:${e} w:val="true"/>` : `<w:${e} w:val="false"/>`, Wi = (e, t) => `<w:${e} w:val="${Pr(t)}"/>`;
	const Xi = new b.XMLSerializer();
	function Vi(e, t) {
		const n = [];
		if (!e) return n;
		for (let r = 0; r < e.childNodes.length; r += 1) {
			const o = e.childNodes[r];
			o?.nodeType !== o.ELEMENT_NODE || "http://schemas.openxmlformats.org/officeDocument/2006/math" !== o.namespaceURI || t && o.localName !== t || n.push(o);
		}
		return n;
	}
	function Gi(e, t) {
		return Vi(e, t)[0];
	}
	function Zi(e, t) {
		return e?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/math", t) ?? e?.getAttribute(`m:${t}`) ?? e?.getAttribute(t) ?? void 0;
	}
	function Yi(e, t) {
		const n = Zi(e, t);
		if (void 0 === n) return;
		const r = Number(n);
		return Number.isFinite(r) ? r : void 0;
	}
	function Ji(e, t = !1) {
		return void 0 === e ? t : "0" !== e && "false" !== e;
	}
	function Qi(e, t) {
		if (e) return Vi(e).filter((e) => !t.includes(e.localName ?? "")).map((e) => Xi.serializeToString(e).replace(/\s+xmlns:m="[^"]*"/g, "")).join("") || void 0;
	}
	function Ki(e) {
		return e ? Vi(e).map(ta) : [];
	}
	function ea(e, t, n = !1) {
		const r = Ki(Gi(e, "e")), o = Ki(Gi(e, "sub")), i = Ki(Gi(e, "sup"));
		return {
			kind: t,
			base: r,
			...o.length > 0 ? { [n ? "preSubscript" : "subscript"]: o } : {},
			...i.length > 0 ? { [n ? "preSuperscript" : "superscript"]: i } : {}
		};
	}
	function ta(e) {
		switch (e.localName) {
			case "r": return function(e) {
				const t = Gi(e, "t")?.textContent ?? "", n = Gi(e, "rPr"), r = Zi(Gi(n, "sty"), "val"), o = Zi(Gi(n, "scr"), "val"), i = "double-struck" === o ? "doubleStruck" : "sans-serif" === o ? "sansSerif" : o, a = n ? {
					...i ? { script: i } : {},
					...Gi(n, "nor") ? { normalText: !0 } : {},
					..."b" === r || "bi" === r ? { bold: !0 } : {},
					..."i" === r || "bi" === r ? { italic: !0 } : {}
				} : void 0, s = Qi(n, [
					"sty",
					"scr",
					"nor",
					"b",
					"i"
				]);
				return {
					kind: "text",
					value: t,
					...a && Object.keys(a).length > 0 ? { style: a } : {},
					...s ? { unknownPr: s } : {}
				};
			}(e);
			case "f": return function(e) {
				const t = Gi(e, "fPr"), n = Zi(Gi(t, "type"), "val"), r = "noBar" === n ? "noBar" : "skw" === n ? "skew" : "lin" === n ? "linear" : "bar";
				return {
					kind: "fraction",
					numerator: Ki(Gi(e, "num")),
					denominator: Ki(Gi(e, "den")),
					fractionType: r,
					bar: "bar" === r,
					...Qi(t, ["type", "ctrlPr"]) ? { unknownPr: Qi(t, ["type", "ctrlPr"]) } : {}
				};
			}(e);
			case "rad": {
				const t = Gi(e, "radPr");
				return {
					kind: "radical",
					radicand: Ki(Gi(e, "e")),
					...Gi(e, "deg") ? { degree: Ki(Gi(e, "deg")) } : {},
					hideDegree: Ji(Zi(Gi(t, "degHide"), "val")),
					...Qi(t, ["degHide", "ctrlPr"]) ? { unknownPr: Qi(t, ["degHide", "ctrlPr"]) } : {}
				};
			}
			case "sSub":
			case "sSup":
			case "sSubSup": return ea(e, "script");
			case "sPre": return ea(e, "script", !0);
			case "d": {
				const t = Gi(e, "dPr"), n = Zi(Gi(t, "grow"), "val"), r = Zi(Gi(t, "loc"), "val"), o = Zi(Gi(t, "align"), "val");
				return {
					kind: "delimiter",
					children: Vi(e, "e").map(Ki),
					...Zi(Gi(t, "begChr"), "val") ? { begin: Zi(Gi(t, "begChr"), "val") } : {},
					...Zi(Gi(t, "endChr"), "val") ? { end: Zi(Gi(t, "endChr"), "val") } : {},
					...Zi(Gi(t, "sepChr"), "val") ? { separator: Zi(Gi(t, "sepChr"), "val") } : {},
					grow: "0" !== n,
					...void 0 !== Yi(Gi(t, "maxSz"), "val") ? { maxSize: Yi(Gi(t, "maxSz"), "val") } : {},
					...void 0 !== Yi(Gi(t, "minSz"), "val") ? { minSize: Yi(Gi(t, "minSz"), "val") } : {},
					..."left" === r || "center" === r || "right" === r ? { location: r } : {},
					..."left" === o || "center" === o || "right" === o ? { alignment: o } : {},
					...Qi(t, [
						"begChr",
						"endChr",
						"sepChr",
						"grow",
						"maxSz",
						"minSz",
						"loc",
						"align",
						"ctrlPr"
					]) ? { unknownPr: Qi(t, [
						"begChr",
						"endChr",
						"sepChr",
						"grow",
						"maxSz",
						"minSz",
						"loc",
						"align",
						"ctrlPr"
					]) } : {}
				};
			}
			case "acc": {
				const t = Gi(e, "accPr"), n = Zi(Gi(t, "pos"), "val");
				return {
					kind: "accent",
					accent: Zi(Gi(t, "chr"), "val") ?? "¯",
					children: Ki(Gi(e, "e")),
					...n ? { position: n } : {},
					...Qi(t, [
						"chr",
						"pos",
						"ctrlPr"
					]) ? { unknownPr: Qi(t, [
						"chr",
						"pos",
						"ctrlPr"
					]) } : {}
				};
			}
			case "bar": {
				const t = Gi(e, "barPr"), n = Zi(Gi(t, "pos"), "val");
				return {
					kind: "bar",
					children: Ki(Gi(e, "e")),
					position: "bot" === n || "bottom" === n ? "bottom" : "top",
					...Qi(t, ["pos", "ctrlPr"]) ? { unknownPr: Qi(t, ["pos", "ctrlPr"]) } : {}
				};
			}
			case "nary": {
				const t = Gi(e, "naryPr"), n = Zi(Gi(t, "limLoc"), "val"), r = Zi(Gi(t, "grow"), "val");
				return {
					kind: "nary",
					operator: Zi(Gi(t, "chr"), "val") ?? "∑",
					children: Ki(Gi(e, "e")),
					...Vi(e, "sub").length > 0 ? { subscript: Ki(Gi(e, "sub")) } : {},
					...Vi(e, "sup").length > 0 ? { superscript: Ki(Gi(e, "sup")) } : {},
					grow: "0" !== r,
					..."subSup" === n || "undOvr" === n ? { limitLocation: n } : {},
					hideSubscript: Ji(Zi(Gi(t, "subHide"), "val")),
					hideSuperscript: Ji(Zi(Gi(t, "supHide"), "val")),
					...Qi(t, [
						"chr",
						"grow",
						"limLoc",
						"subHide",
						"supHide",
						"ctrlPr"
					]) ? { unknownPr: Qi(t, [
						"chr",
						"grow",
						"limLoc",
						"subHide",
						"supHide",
						"ctrlPr"
					]) } : {}
				};
			}
			case "limLow": return {
				kind: "limit",
				operator: "low",
				base: Ki(Gi(e, "e")),
				limit: Ki(Gi(e, "lim"))
			};
			case "limUpp": return {
				kind: "limit",
				operator: "upper",
				base: Ki(Gi(e, "e")),
				limit: Ki(Gi(e, "lim"))
			};
			case "m": {
				const t = Gi(e, "mPr"), n = Zi(Gi(t, "jc"), "val");
				return {
					kind: "matrix",
					rows: Vi(e, "mr").map((e) => Vi(e, "e").map(Ki)),
					..."left" === n || "center" === n || "right" === n ? { alignment: n } : {},
					...Qi(t, [
						"jc",
						"mc",
						"ctrlPr"
					]) ? { unknownPr: Qi(t, [
						"jc",
						"mc",
						"ctrlPr"
					]) } : {}
				};
			}
			case "eqArr": {
				const t = Gi(e, "eqArrPr"), n = Zi(Gi(t, "defJc"), "val"), r = function(e) {
					let t = !1;
					const n = [], r = [];
					for (const o of Vi(e, "e")) {
						const e = [], i = [];
						for (const n of Vi(o)) {
							const r = "r" === n.localName ? Gi(n, "t")?.textContent ?? "" : "";
							if (r.includes("&") || "#" === r.trim()) if ("#" !== r.trim()) for (const t of r) if ("&" === t) i.push(e.length);
							else {
								const n = e[e.length - 1];
								"text" === n?.kind ? n.value += t : e.push({
									kind: "text",
									value: t
								});
							}
							else t = !0;
							else e.push(ta(n));
						}
						n.push(e), r.push(i);
					}
					return {
						rows: n,
						columnStarts: r,
						numbered: t
					};
				}(e), o = Vi(t, "jc").map((e) => Zi(e, "val")), i = Yi(Gi(t, "rSp"), "val"), a = Ji(Zi(Gi(t, "maxDist"), "val"));
				return {
					kind: "equationArray",
					rows: r.rows,
					columnStarts: r.columnStarts,
					numbered: r.numbered,
					...o.length > 0 ? { columnJustification: o.map((e) => "left" === e || "right" === e ? e : "center") } : {},
					..."left" === n || "center" === n || "right" === n ? { alignment: n } : {},
					justify: a,
					...void 0 !== i ? { maxDistance: i } : {},
					...void 0 !== Yi(Gi(t, "minDist"), "val") ? { minDistance: Yi(Gi(t, "minDist"), "val") } : {},
					...Qi(t, [
						"defJc",
						"jc",
						"useJust",
						"maxDist",
						"minDist",
						"rSp",
						"ctrlPr"
					]) ? { unknownPr: Qi(t, [
						"defJc",
						"jc",
						"useJust",
						"maxDist",
						"minDist",
						"ctrlPr"
					]) } : {}
				};
			}
			case "box": return {
				kind: "box",
				children: Ki(Gi(e, "e"))
			};
			case "borderBox": {
				const t = Gi(e, "borderBoxPr"), n = (e) => {
					const n = Zi(Gi(t, e), "val");
					return void 0 === n ? void 0 : Ji(n);
				}, r = {
					top: !0 !== n("hideTop"),
					bottom: !0 !== n("hideBot"),
					left: !0 !== n("hideLeft"),
					right: !0 !== n("hideRight")
				}, o = {
					horizontal: n("strikeH") ?? !1,
					vertical: n("strikeV") ?? !1,
					diagonalUp: n("strikeBLTR") ?? !1,
					diagonalDown: n("strikeTLBR") ?? !1
				};
				return {
					kind: "box",
					children: Ki(Gi(e, "e")),
					border: !0,
					borderSides: r,
					borderStrike: o,
					...Qi(t, [
						"top",
						"bottom",
						"left",
						"right",
						"hideTop",
						"hideBot",
						"hideLeft",
						"hideRight",
						"strikeH",
						"strikeV",
						"strikeBLTR",
						"strikeTLBR",
						"ctrlPr"
					]) ? { unknownPr: Qi(t, [
						"top",
						"bottom",
						"left",
						"right",
						"hideTop",
						"hideBottom",
						"hideLeft",
						"hideRight",
						"strikeH",
						"strikeV",
						"strikeUp",
						"strikeDown",
						"ctrlPr"
					]) } : {}
				};
			}
			case "phant": {
				const t = Gi(e, "phantPr");
				return {
					kind: "box",
					children: Ki(Gi(e, "e")),
					hidden: !0,
					showPhantom: Ji(Zi(Gi(t, "show"), "val")),
					phantomZero: {
						width: Ji(Zi(Gi(t, "zeroWid"), "val")),
						ascent: Ji(Zi(Gi(t, "zeroAsc"), "val")),
						descent: Ji(Zi(Gi(t, "zeroDesc"), "val"))
					},
					...Qi(t, [
						"show",
						"zeroWid",
						"zeroAsc",
						"zeroDesc",
						"ctrlPr"
					]) ? { unknownPr: Qi(t, [
						"show",
						"zeroWid",
						"zeroAsc",
						"zeroDesc",
						"ctrlPr"
					]) } : {}
				};
			}
			case "groupChr": {
				const t = Gi(e, "groupChrPr"), n = Zi(Gi(t, "pos"), "val");
				return {
					kind: "accent",
					accent: Zi(Gi(t, "chr"), "val") ?? "¯",
					children: Ki(Gi(e, "e")),
					...n ? { position: n } : {},
					groupChr: !0,
					...Qi(t, [
						"chr",
						"pos",
						"vertJc",
						"ctrlPr"
					]) ? { unknownPr: Qi(t, [
						"chr",
						"pos",
						"vertJc",
						"ctrlPr"
					]) } : {}
				};
			}
			case "func": return {
				kind: "group",
				children: [...Ki(Gi(e, "fName")), ...Ki(Gi(e, "e"))]
			};
			default: return {
				kind: "raw",
				xml: Xi.serializeToString(e),
				fallbackText: e.textContent ?? ""
			};
		}
	}
	function na(e) {
		const t = "oMathPara" === e.localName, n = t ? Gi(e, "oMath") : e, r = Gi(n, "mathPr"), o = Zi(Gi(Gi(e, "oMathParaPr"), "jc"), "val");
		return {
			version: 1,
			children: n ? Vi(n).filter((e) => "mathPr" !== e.localName).map(ta) : [],
			display: t,
			..."centerGroup" === o || "center" === o || "left" === o || "right" === o ? { displayAlignment: o } : {},
			...r ? { mathPrXml: Xi.serializeToString(r) } : {},
			sourceXml: Xi.serializeToString(e)
		};
	}
	const ra = /* @__PURE__ */ new Set([
		"alias",
		"tag",
		"id",
		"lock",
		"placeholder",
		"dataBinding",
		"temporary",
		"appearance",
		"showingPlcHdr",
		"color",
		"text",
		"richText",
		"picture",
		"comboBox",
		"dropDownList",
		"date",
		"repeatingSection",
		"repeatingSectionItem",
		"group",
		"equation",
		"citation",
		"bibliography"
	]), oa = /* @__PURE__ */ new Set(["repeatingSection", "repeatingSectionItem"]);
	function ia(e) {
		if (!e) return {};
		const t = {}, n = Ln(e, Cn, "alias");
		if (n) {
			const e = Bn(n, "val");
			null !== e && (t.alias = e);
		}
		const r = Ln(e, Cn, "tag");
		if (r) {
			const e = Bn(r, "val");
			null !== e && (t.tag = e);
		}
		const o = Ln(e, Cn, "id");
		if (o) {
			const e = Bn(o, "val");
			null !== e && (t.id = e);
		}
		const i = Ln(e, Cn, "lock");
		if (i) {
			const e = Bn(i, "val");
			null !== e && (t.lock = e);
		}
		const a = Ln(e, Cn, "appearance");
		if (a) {
			const e = Bn(a, "val");
			null !== e && (t.appearance = e);
		}
		const s = Ln(e, Cn, "showingPlcHdr");
		if (s) {
			const e = Bn(s, "val");
			t.showingPlcHdr = null === e || jn(e);
		}
		const l = Ln(e, Cn, "temporary");
		if (l) {
			const e = Bn(l, "val");
			t.temporary = null === e || jn(e);
		}
		const c = Ln(e, Cn, "color");
		if (c) {
			const e = Bn(c, "val");
			null !== e && (t.color = e);
		}
		const u = Ln(e, Cn, "placeholder");
		if (u) {
			const e = Ln(u, Cn, "docPart");
			if (e) {
				const n = Bn(e, "val");
				null !== n && (t.placeholderDocPart = n);
			}
		}
		const d = Ln(e, Cn, "dataBinding");
		d && (t.dataBinding = function(e) {
			const t = {}, n = /* @__PURE__ */ new Set([
				"prefixMappings",
				"xpath",
				"storeItemID"
			]), r = Array.from(e.attributes).some((e) => "http://www.w3.org/2000/xmlns/" !== e.namespaceURI && "xmlns" !== e.name && (!(!e.namespaceURI || "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI) || !n.has(e.localName ?? e.name))), o = Array.from(e.childNodes).some((e) => {
				if (e.nodeType !== e.ELEMENT_NODE) return !1;
				const t = e;
				return "http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== t.namespaceURI || !n.has(t.localName ?? "");
			});
			(r || o) && (t.sourceXml = new b.XMLSerializer().serializeToString(e));
			const i = Bn(e, "prefixMappings"), a = Bn(e, "xpath"), s = Bn(e, "storeItemID");
			null !== i && (t.prefixMappings = i);
			null !== a && (t.xpath = a);
			null !== s && (t.storeItemID = s);
			if (void 0 === t.prefixMappings) {
				const n = Bn(Ln(e, Cn, "prefixMappings"), "val");
				null !== n && (t.prefixMappings = n);
			}
			if (void 0 === t.xpath) {
				const n = Bn(Ln(e, Cn, "xpath"), "val");
				null !== n && (t.xpath = n);
			}
			if (void 0 === t.storeItemID) {
				const n = Bn(Ln(e, Cn, "storeItemID"), "val");
				null !== n && (t.storeItemID = n);
			}
			return t;
		}(d));
		const p = function(e) {
			const t = Ln(e, Cn, "comboBox");
			if (t) {
				const e = Ln(t, Cn, "lastSelectedValue");
				return {
					kind: "comboBox",
					listItems: aa(t),
					...e ? { lastSelectedValue: Bn(e, "val") ?? void 0 } : {}
				};
			}
			const n = Ln(e, Cn, "dropDownList");
			if (n) {
				const e = Ln(n, Cn, "lastSelectedValue");
				return {
					kind: "dropDownList",
					listItems: aa(n),
					...e ? { lastSelectedValue: Bn(e, "val") ?? void 0 } : {}
				};
			}
			const r = Ln(e, Cn, "date");
			if (r) {
				const e = Bn(r, "fullDate") ?? void 0, t = Ln(r, Cn, "dateFormat"), n = Ln(r, Cn, "lid"), o = Ln(r, Cn, "calendar"), i = Ln(r, Cn, "storeMappedDataAs");
				return {
					kind: "date",
					fullDate: e,
					dateFormat: t ? Bn(t, "val") ?? void 0 : void 0,
					lid: n ? Bn(n, "val") ?? void 0 : void 0,
					calendar: o ? Bn(o, "val") ?? void 0 : void 0,
					storeMappedDataAs: i ? Bn(i, "val") ?? void 0 : void 0
				};
			}
			const o = Ln(e, Cn, "text");
			if (o) {
				const e = Bn(o, "multiLine");
				return {
					kind: "text",
					...null !== e ? { multiline: jn(e) } : {}
				};
			}
			for (const a of [
				"richText",
				"picture",
				"group",
				"equation",
				"citation",
				"bibliography"
			]) if (Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", a)) return { kind: a };
			if (Fn(e, "repeatingSection") || Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "repeatingSection")) return { kind: "repeatingSection" };
			if (Fn(e, "repeatingSectionItem") || Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "repeatingSectionItem")) return { kind: "repeatingSectionItem" };
			const i = On(e, "checkbox");
			if (i) {
				const e = Ln(i, An, "checked"), t = Ln(i, An, "checkedState"), n = Ln(i, An, "uncheckedState"), r = Bn(e, "val"), o = e ? null === r || jn(r) : void 0;
				return {
					kind: "checkbox",
					...void 0 !== o ? { checked: o } : {},
					...t ? {
						checkedStateFont: Bn(t, "font") ?? void 0,
						checkedStateChar: Bn(t, "char") ?? void 0
					} : {},
					...n ? {
						uncheckedStateFont: Bn(n, "font") ?? void 0,
						uncheckedStateChar: Bn(n, "char") ?? void 0
					} : {}
				};
			}
		}(e);
		if (p) {
			t.subtype = p;
			for (let n = 0; n < e.childNodes.length; n += 1) {
				const r = e.childNodes[n];
				if (r?.nodeType !== r.ELEMENT_NODE) continue;
				const o = r;
				if (o.localName === p.kind && ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" === o.namespaceURI || "http://schemas.microsoft.com/office/word/2010/wordml" === o.namespaceURI || "http://schemas.microsoft.com/office/word/2012/wordml" === o.namespaceURI)) {
					t.subtypeSourceXml = new b.XMLSerializer().serializeToString(o);
					break;
				}
			}
			if ("repeatingSection" === p.kind) {
				const n = Fn(e, "repeatingSection") ?? Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "repeatingSection");
				if (n) {
					const e = Fn(n, "sectionTitle"), r = Fn(n, "doNotAllowInsertDeleteSection"), o = {}, i = Bn(e, "val");
					if (null !== i && (o.sectionTitle = i), r) {
						const e = Bn(r, "val");
						o.doNotAllowInsertDeleteSection = null === e || jn(e);
					}
					Object.keys(o).length > 0 && (t.repeatingSectionProperties = o);
				}
			}
		}
		const f = function(e) {
			let t = "";
			for (let n = 0; n < e.childNodes.length; n += 1) {
				const r = e.childNodes[n];
				if (r?.nodeType !== r.ELEMENT_NODE) continue;
				const o = r, i = o.localName && "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === o.namespaceURI && ra.has(o.localName), a = o.localName && "http://schemas.microsoft.com/office/word/2012/wordml" === o.namespaceURI && oa.has(o.localName), s = "http://schemas.microsoft.com/office/word/2010/wordml" === o.namespaceURI && "checkbox" === o.localName;
				i || a || s || (t += new b.XMLSerializer().serializeToString(o));
			}
			return t;
		}(e);
		return f.length > 0 && (t.unknownXml = f), t;
	}
	function aa(e) {
		const t = Rn(e, Cn, "listItem");
		if (0 !== t.length) return t.map((e) => ({
			displayText: Bn(e, "displayText") ?? void 0,
			value: Bn(e, "value") ?? void 0
		}));
	}
	const sa = new b.XMLSerializer();
	function la(e) {
		return e.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
	}
	function ca(e) {
		const t = [];
		for (let n = 0; n < e.attributes.length; n += 1) {
			const r = e.attributes.item(n);
			r && "xmlns" !== r.name && ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== r.namespaceURI || "uri" !== r.localName && "element" !== r.localName) && t.push(`${r.name}="${la(r.value)}"`);
		}
		return t.length > 0 ? t.join(" ") : void 0;
	}
	function ua(e) {
		if (!e) return;
		let t = "";
		const n = Ln(e, Cn, "placeholder");
		n && (t += sa.serializeToString(n).replace(/\s+xmlns:w="[^"]*"/g, ""));
		for (let r = 0; r < e.childNodes.length; r += 1) {
			const n = e.childNodes.item(r);
			if (!n || n.nodeType !== n.ELEMENT_NODE) continue;
			const o = n;
			"http://schemas.openxmlformats.org/wordprocessingml/2006/main" === o.namespaceURI && "attr" === o.localName && (t += sa.serializeToString(o).replace(/\s+xmlns:w="[^"]*"/g, ""));
		}
		for (let r = 0; r < e.childNodes.length; r += 1) {
			const n = e.childNodes.item(r);
			if (!n || n.nodeType !== n.ELEMENT_NODE) continue;
			const o = n;
			("http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== o.namespaceURI || "placeholder" !== o.localName && "attr" !== o.localName) && (t += sa.serializeToString(o).replace(/\s+xmlns:w="[^"]*"/g, ""));
		}
		return t || void 0;
	}
	function da(e) {
		return {
			groupId: G("customXml"),
			...Bn(e, "uri") ? { uri: Bn(e, "uri") } : {},
			...Bn(e, "element") ? { element: Bn(e, "element") } : {},
			...ua(Ln(e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "customXmlPr")) ? { customXmlPrXml: ua(Ln(e, Cn, "customXmlPr")) } : {},
			...ca(e) ? { unknownAttributesXml: ca(e) } : {}
		};
	}
	const pa = new Set(Object.keys({
		solid: [],
		dot: [.75, 2.25],
		sysDot: [.75, .75],
		dash: [3.75, 2.25],
		sysDash: [2.25, 2.25],
		dashDot: [
			3.75,
			2.25,
			.75,
			2.25
		],
		lgDash: [6, 2.25],
		lgDashDot: [
			6,
			2.25,
			.75,
			2.25
		],
		lgDashDotDot: [
			6,
			2.25,
			.75,
			2.25,
			.75,
			2.25
		]
	}));
	function fa(e) {
		return e && pa.has(e) ? e : void 0;
	}
	function ha(e) {
		const t = ma(e);
		return void 0 === t ? void 0 : Math.round(t / re);
	}
	function ma(e) {
		if (null == e || "" === e) return;
		const t = parseInt(e, 10);
		return Number.isFinite(t) ? t : void 0;
	}
	function ga(e) {
		const t = e?.trim();
		if (!t) return null;
		const n = t.match(/^(-?\d+(?:\.\d+)?)(pt|px|in|cm|mm|pc)?$/i);
		if (!n) return null;
		const r = Number(n[1]);
		if (!Number.isFinite(r) || r <= 0) return null;
		switch ((n[2] ?? "px").toLowerCase()) {
			case "pt": return Math.round(r * ne);
			case "in": return Math.round(96 * r);
			case "cm": return Math.round(r / 2.54 * 96);
			case "mm": return Math.round(r / 25.4 * 96);
			case "pc": return Math.round(12 * r * ne);
			default: return Math.round(r);
		}
	}
	function wa(e) {
		const t = Ir(e);
		return t ? `#${t}` : void 0;
	}
	function ba(e) {
		for (let t = 0; t < e.childNodes.length; t += 1) {
			const n = e.childNodes[t];
			if (n?.nodeType !== n.ELEMENT_NODE) continue;
			const r = n;
			if ("inline" === r.localName || "anchor" === r.localName) return {
				element: r,
				kind: r.localName
			};
		}
	}
	function va(e) {
		return "1" === e || "true" === e || "0" !== e && "false" !== e && void 0;
	}
	function ya(e, t) {
		const n = Un(e, t);
		if (!n) return;
		const r = Un(n, "align")?.textContent?.trim(), o = Un(n, "posOffset")?.textContent?.trim(), i = ma(o), a = {
			relativeFrom: n.getAttribute("relativeFrom") ?? void 0,
			...r ? { align: r } : {},
			...void 0 !== i ? { offset: i } : {}
		};
		return void 0 !== a.relativeFrom || void 0 !== a.align || void 0 !== a.offset ? a : void 0;
	}
	function xa(e) {
		const t = ya(e, "positionH"), n = ya(e, "positionV"), r = function(e) {
			return Un(e, "wrapSquare") ? "square" : Un(e, "wrapTight") ? "tight" : Un(e, "wrapThrough") ? "through" : Un(e, "wrapTopAndBottom") ? "topAndBottom" : Un(e, "wrapNone") ? "none" : void 0;
		}(e), o = function(e) {
			const t = Un(e, "wrapSquare") ?? Un(e, "wrapTight") ?? Un(e, "wrapThrough");
			if (!t) return;
			const n = t.getAttribute("wrapText");
			return !n || "bothSides" === n || "left" !== n && "right" !== n && "largest" !== n && "bothSides" !== n ? void 0 : n;
		}(e), i = ma(e.getAttribute("distT")), a = ma(e.getAttribute("distB")), s = ma(e.getAttribute("distL")), l = ma(e.getAttribute("distR")), c = va(e.getAttribute("simplePos")), u = ma(e.getAttribute("relativeHeight")), d = va(e.getAttribute("behindDoc")), p = va(e.getAttribute("locked")), f = va(e.getAttribute("layoutInCell")), h = va(e.getAttribute("allowOverlap"));
		return {
			type: "floating",
			...void 0 !== i ? { distT: i } : {},
			...void 0 !== a ? { distB: a } : {},
			...void 0 !== s ? { distL: s } : {},
			...void 0 !== l ? { distR: l } : {},
			...void 0 !== c ? { simplePos: c } : {},
			...void 0 !== u ? { relativeHeight: u } : {},
			...void 0 !== d ? { behindDoc: d } : {},
			...void 0 !== p ? { locked: p } : {},
			...void 0 !== f ? { layoutInCell: f } : {},
			...void 0 !== h ? { allowOverlap: h } : {},
			...t ? { positionH: t } : {},
			...n ? { positionV: n } : {},
			...r ? { wrap: r } : {},
			...o ? { wrapText: o } : {}
		};
	}
	async function ka(e, t, n, r) {
		const o = Un(e, "blip");
		if (!o) return {
			text: "",
			image: void 0
		};
		const { embed: i, link: a } = function(e) {
			const t = {};
			for (let n = 0; n < e.attributes.length; n += 1) {
				const r = e.attributes[n];
				r && ("embed" === r.localName || "r:embed" === r.name ? t.embed = r.value : "link" !== r.localName && "r:link" !== r.name || (t.link = r.value));
			}
			return t;
		}(o), s = ba(e), l = s?.element ?? e, c = Un(l, "extent"), u = Un(l, "docPr");
		let d = 300, p = 300;
		if (c) {
			const e = c.getAttribute("cx"), t = c.getAttribute("cy");
			e && (d = Math.round(parseInt(e, 10) / re)), t && (p = Math.round(parseInt(t, 10) / re));
		}
		const f = u ? Bn(u, "descr") ?? Bn(u, "title") : null, h = function(e) {
			const t = Un(e, "srcRect");
			if (!t) return;
			const n = (e) => {
				const n = t.getAttribute(e);
				if (null === n || "" === n) return;
				const r = parseInt(n, 10);
				return Number.isFinite(r) && 0 !== r ? r / ae : void 0;
			}, r = {
				left: n("l"),
				top: n("t"),
				right: n("r"),
				bottom: n("b")
			};
			return void 0 !== r.left || void 0 !== r.top || void 0 !== r.right || void 0 !== r.bottom ? r : void 0;
		}(e), m = function(e) {
			const t = Un(e, "pic"), n = t && Un(t, "spPr");
			if (!n) return;
			let r = null;
			for (let l = 0; l < n.childNodes.length; l += 1) {
				const e = n.childNodes[l];
				if (1 !== e?.nodeType) continue;
				const t = e;
				if ("prstGeom" === t.localName) {
					r = t;
					break;
				}
			}
			const o = r?.getAttribute("prst");
			if (!r || !o || "rect" === o) return;
			const i = {}, a = Array.from(r.childNodes).find((e) => 1 === e?.nodeType && "avLst" === e.localName);
			if (a) for (let l = 0; l < a.childNodes.length; l += 1) {
				const e = a.childNodes[l];
				if (1 !== e?.nodeType || "gd" !== e.localName) continue;
				const t = e, n = t.getAttribute("name"), r = (t.getAttribute("fmla") ?? "").match(/(-?\d+(?:\.\d+)?)\s*$/);
				n && r && (i[n] = Number(r[1]));
			}
			const s = {
				preset: o,
				rawXml: new b.XMLSerializer().serializeToString(r)
			};
			return Object.keys(i).length > 0 && (s.adjustments = i), s;
		}(e), g = function(e) {
			if (Un(e, "tile")) return "tile";
		}(e), w = function(e) {
			const t = Un(e, "pic"), n = t && Un(t, "spPr");
			if (n) for (let r = 0; r < n.childNodes.length; r += 1) {
				const e = n.childNodes[r];
				if (1 !== e?.nodeType) continue;
				const t = e;
				if ("ln" !== t.localName) continue;
				const o = wa(Un(t, "srgbClr")?.getAttribute("val"));
				if (!o) return;
				const i = { color: o }, a = ma(t.getAttribute("w"));
				void 0 !== a && (i.widthPt = cr(a / oe, 2));
				const s = fa(Un(t, "prstDash")?.getAttribute("val"));
				return s && (i.dash = s), i;
			}
		}(e), v = function(e) {
			const t = Un(e, "alphaModFix");
			if (!t) return;
			const n = t.getAttribute("amt");
			if (null === n || "" === n) return;
			const r = parseInt(n, 10);
			return Number.isFinite(r) ? Math.round(1e3 * (1 - Math.max(0, Math.min(ae, r)) / ae)) / 1e3 : void 0;
		}(e), y = function(e) {
			const t = Un(e, "xfrm");
			if (!t) return {};
			const n = {}, r = t.getAttribute("rot");
			if (r) {
				const e = parseInt(r, 10);
				Number.isFinite(e) && 0 !== e && (n.rotation = e / se);
			}
			const o = t.getAttribute("flipH");
			"1" !== o && "true" !== o || (n.flipH = !0);
			const i = t.getAttribute("flipV");
			return "1" !== i && "true" !== i || (n.flipV = !0), n;
		}(e), x = "anchor" === s?.kind ? xa(s.element) : void 0, k = "anchor" === s?.kind ? function(e) {
			const t = Un(e, "wrapPolygon");
			if (!t) return;
			const n = [];
			for (let r = 0; r < t.childNodes.length; r += 1) {
				const e = t.childNodes[r];
				if (1 !== e?.nodeType) continue;
				const o = e;
				if ("start" !== o.localName && "lineTo" !== o.localName) continue;
				const i = ma(o.getAttribute("x")), a = ma(o.getAttribute("y"));
				void 0 !== i && void 0 !== a && n.push({
					x: i / 21600,
					y: a / 21600
				});
			}
			if (n.length >= 2) {
				const e = n[0], t = n[n.length - 1];
				Math.abs(e.x - t.x) < 1e-6 && Math.abs(e.y - t.y) < 1e-6 && n.pop();
			}
			return n.length >= 3 ? n : void 0;
		}(s.element) : void 0, S = {
			width: d,
			height: p,
			...null !== f ? { alt: f } : {},
			...h ? { crop: h } : {},
			...m ? {
				cropShape: m,
				cropFit: "fill"
			} : {},
			...g ? { fillMode: g } : {},
			...w ? { border: w } : {},
			...void 0 !== v ? { transparency: v } : {},
			...void 0 !== y.rotation ? { rotation: y.rotation } : {},
			...y.flipH ? { flipH: !0 } : {},
			...y.flipV ? { flipV: !0 } : {},
			...x ? { floating: x } : {},
			...k ? { wrapPolygon: k } : {}
		}, N = i ? n.get(i) : void 0, E = a ? n.get(a) : void 0;
		if (E && function(e) {
			return /^[a-z][a-z0-9+.-]*:\/\//i.test(e) || e.startsWith("//");
		}(E)) return {
			text: "￼",
			image: {
				src: "",
				linkedSrc: E,
				...S
			}
		};
		const I = N ?? E;
		if (I) {
			const e = await Zn(t, r, I);
			if (e) return {
				text: "￼",
				image: {
					src: e,
					...S
				}
			};
		}
		return {
			text: "",
			image: void 0
		};
	}
	function Sa(e) {
		const t = e?.trim();
		if (!t) return;
		if (t.endsWith("%")) {
			const e = Number(t.slice(0, -1));
			return Number.isFinite(e) && 0 !== e ? e / 100 : void 0;
		}
		if (/f$/i.test(t)) {
			const e = Number(t.slice(0, -1));
			return Number.isFinite(e) && 0 !== e ? e / 65536 : void 0;
		}
		const n = Number(t);
		return Number.isFinite(n) && 0 !== n ? n / 65536 : void 0;
	}
	async function Na(e, t, n, r) {
		const o = Un(e, "imagedata");
		if (!o) return;
		const i = function(e) {
			for (let t = 0; t < e.attributes.length; t += 1) {
				const n = e.attributes[t];
				if (n && ("id" === n.localName || "r:id" === n.name)) return n.value;
			}
		}(o), a = i ? n.get(i) : void 0;
		if (!a) return;
		const s = function(e) {
			const t = {};
			if (!e) return t;
			for (const n of e.split(";")) {
				const e = n.indexOf(":");
				if (e < 0) continue;
				const r = n.slice(0, e).trim().toLowerCase(), o = n.slice(e + 1).trim();
				if ("width" === r) {
					const e = ga(o);
					null !== e && (t.width = e);
				} else if ("height" === r) {
					const e = ga(o);
					null !== e && (t.height = e);
				}
			}
			return t;
		}(Un(e, "shape")?.getAttribute("style")), l = function(e) {
			const t = {
				left: Sa(Bn(e, "cropleft")),
				top: Sa(Bn(e, "croptop")),
				right: Sa(Bn(e, "cropright")),
				bottom: Sa(Bn(e, "cropbottom"))
			};
			if (void 0 !== t.left || void 0 !== t.top || void 0 !== t.right || void 0 !== t.bottom) return t;
		}(o), c = Bn(o, "title") ?? o.getAttribute("o:title"), u = await Zn(t, r, a);
		return u ? {
			src: u,
			width: s.width ?? 300,
			height: s.height ?? 300,
			...c ? { alt: c } : {},
			...l ? { crop: l } : {}
		} : void 0;
	}
	async function Ea(e, t) {
		const n = Un(e, "wsp");
		if (!n) return;
		const r = ba(e), o = r?.element ?? e, i = Un(o, "extent"), a = ha(i?.getAttribute("cx")) ?? 300, s = ha(i?.getAttribute("cy")) ?? 300, l = Un(o, "docPr"), c = l ? Bn(l, "name") : null, u = l ? Bn(l, "descr") ?? Bn(l, "title") : null, d = "anchor" === r?.kind ? xa(r.element) : void 0, p = Un(n, "txbxContent"), f = p && t ? await t(p) : [], h = function(e) {
			const t = Un(e, "spPr");
			if (!t) return;
			const n = {}, r = Un(t, "prstGeom")?.getAttribute("prst");
			r && (n.preset = r);
			for (let o = 0; o < t.childNodes.length; o += 1) {
				const e = t.childNodes[o];
				if (e?.nodeType !== e.ELEMENT_NODE) continue;
				const r = e;
				if ("solidFill" === r.localName) {
					const e = wa(Un(r, "srgbClr")?.getAttribute("val"));
					e && (n.fill = e);
				} else if ("ln" === r.localName) {
					const e = ma(r.getAttribute("w"));
					void 0 !== e && (n.borderWidthPt = cr(e / oe, 2));
					const t = wa(Un(r, "srgbClr")?.getAttribute("val"));
					t && (n.borderColor = t);
				}
			}
			return Object.keys(n).length > 0 ? n : void 0;
		}(n), m = function(e) {
			const t = Un(e, "bodyPr");
			if (!t) return;
			const n = {}, r = ha(t.getAttribute("lIns")), o = ha(t.getAttribute("tIns")), i = ha(t.getAttribute("rIns")), a = ha(t.getAttribute("bIns"));
			void 0 !== r && (n.paddingLeft = r), void 0 !== o && (n.paddingTop = o), void 0 !== i && (n.paddingRight = i), void 0 !== a && (n.paddingBottom = a);
			const s = t.getAttribute("anchor");
			s && (n.anchor = s);
			const l = t.getAttribute("wrap");
			l && (n.wrap = l);
			const c = t.getAttribute("vert");
			return "vert" !== c && "vert270" !== c && "wordArtVert" !== c || (n.vert = c), Un(t, "spAutoFit") && (n.autoFit = !0), Object.keys(n).length > 0 ? n : void 0;
		}(n), g = function(e) {
			const t = Un(e, "spPr");
			if (!t) return;
			const r = ma(Un(t, "xfrm")?.getAttribute("rot"));
			return void 0 !== r && 0 !== r && (Math.round(r / 6e4) % 360 + 360) % 360 || void 0;
		}(n);
		return {
			width: a,
			height: s,
			blocks: f,
			...d ? { floating: d } : {},
			...void 0 !== g ? { rotation: g } : {},
			...c ? { name: c } : {},
			...u ? { alt: u } : {},
			...h ? { shape: h } : {},
			...m ? { body: m } : {}
		};
	}
	function Ia(e) {
		let t;
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			if (r?.nodeType !== r.ELEMENT_NODE) continue;
			const o = r;
			if ("Choice" !== o.localName) continue;
			const i = Un(o, "drawing");
			if (!i) continue;
			void 0 === t && (t = i);
			const a = o.getAttribute("Requires") ?? "";
			if (/\bwps\b/.test(a)) return i;
		}
		return t;
	}
	function Ta(e) {
		const t = Bn(e, "id");
		if (!t) return;
		if ("bookmarkEnd" === e.localName) return {
			kind: "end",
			docxId: t
		};
		const n = Bn(e, "name") ?? void 0, r = Bn(e, "colFirst"), o = Bn(e, "colLast"), i = null !== r ? Number.parseInt(r, 10) : void 0, a = null !== o ? Number.parseInt(o, 10) : void 0;
		return {
			kind: "start",
			docxId: t,
			...void 0 !== n ? { name: n } : {},
			...void 0 === i || Number.isNaN(i) ? {} : { colFirst: i },
			...void 0 === a || Number.isNaN(a) ? {} : { colLast: a }
		};
	}
	function Ca(e) {
		const t = Bn(e, "id");
		if (t) return {
			kind: "commentRangeEnd" === e.localName ? "end" : "start",
			docxId: t
		};
	}
	function $a(e) {
		const t = new b.XMLSerializer().serializeToString(e);
		let n = 2166136261;
		for (let r = 0; r < t.length; r += 1) n ^= t.charCodeAt(r), n = Math.imul(n, 16777619);
		return `revision:${n >>> 0}`;
	}
	function Aa(e) {
		const t = e.localName;
		if ("ins" !== t && "del" !== t && "moveFrom" !== t && "moveTo" !== t) return;
		const n = Bn(e, "date"), r = n ? Date.parse(n) : NaN, o = "del" === t || "moveFrom" === t;
		return {
			id: Bn(e, "id") ?? $a(e),
			type: o ? "delete" : "insert",
			author: Bn(e, "author") ?? "Unknown",
			date: Number.isFinite(r) ? r : 0,
			..."moveFrom" === t ? { move: "from" } : "moveTo" === t ? { move: "to" } : {}
		};
	}
	function _a(e) {
		const t = /^move(From|To)Range(Start|End)$/.exec(e.localName ?? "");
		if (!t) return;
		const n = "From" === t[1] ? "from" : "to", r = "Start" === t[2] ? "start" : "end", o = Bn(e, "date"), i = o ? Date.parse(o) : NaN, a = Bn(e, "colFirst"), s = Bn(e, "colLast"), l = null !== a ? Number.parseInt(a, 10) : NaN, c = null !== s ? Number.parseInt(s, 10) : NaN, u = Bn(e, "name") ?? void 0, d = Bn(e, "author") ?? void 0, p = Bn(e, "displacedByCustomXml") ?? void 0;
		return {
			move: n,
			edge: r,
			id: Bn(e, "id") ?? $a(e),
			...void 0 !== u ? { name: u } : {},
			...void 0 !== d ? { author: d } : {},
			...Number.isFinite(i) ? { date: i } : {},
			...Number.isFinite(l) ? { columnFirst: l } : {},
			...Number.isFinite(c) ? { columnLast: c } : {},
			...void 0 !== p ? { displacedByCustomXml: p } : {}
		};
	}
	async function Pa(e, t, n, r, o, i) {
		const a = [];
		let s, l, c, u = 0;
		const d = [], p = [], f = (e) => {
			a.push(e), u += e.length;
		}, h = i ?? e.childNodes;
		for (let m = 0; m < h.length; m += 1) {
			const e = h[m];
			if (e?.nodeType !== e.ELEMENT_NODE) continue;
			const i = e;
			if ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" === i.namespaceURI) if ("t" === i.localName || "delText" === i.localName) f(i.textContent ?? "");
			else if ("tab" === i.localName) f("	");
			else if ("noBreakHyphen" === i.localName) f("‑");
			else if ("softHyphen" === i.localName) f("­");
			else if ("br" === i.localName) {
				const e = Bn(i, "type");
				f("page" === e ? "\f" : "column" === e ? "\v" : "\n");
			} else {
				if ("lastRenderedPageBreak" === i.localName) continue;
				if ("bookmarkStart" === i.localName || "bookmarkEnd" === i.localName) {
					const e = Ta(i);
					e && d.push({
						offset: u,
						marker: e
					});
					continue;
				}
				if ("commentRangeStart" === i.localName || "commentRangeEnd" === i.localName) {
					const e = Ca(i);
					e && p.push({
						offset: u,
						marker: e
					});
					continue;
				}
				if ("proofErr" === i.localName || "commentReference" === i.localName || "permStart" === i.localName || "permEnd" === i.localName) continue;
				if ("cr" === i.localName) f("\n");
				else if ("drawing" === i.localName) {
					const e = await ka(i, t, n, r);
					if (e.image) f(e.text), s = e.image;
					else {
						const e = await Ea(i, o);
						e && (f("￼"), l = e);
					}
				} else if ("pict" === i.localName) {
					const e = await Na(i, t, n, r);
					e && (f("￼"), s = e);
				} else if ("sym" === i.localName) {
					const e = Bn(i, "font") ?? "", t = Bn(i, "char") ?? "", n = parseInt(t, 16);
					f(Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : "?"), c = {
						font: e,
						char: t
					};
				}
			}
			else if ("AlternateContent" === i.localName) {
				const e = Ia(i);
				if (e) {
					const t = await Ea(e, o);
					t && (f("￼"), l = t);
				}
			}
		}
		return {
			text: a.join(""),
			image: s,
			...l ? { textBox: l } : {},
			...d.length > 0 ? { innerBookmarks: d } : {},
			...p.length > 0 ? { innerComments: p } : {},
			...c ? { sym: c } : {}
		};
	}
	async function Ra(e, t, n, r, o, i, a, s) {
		const l = [], c = [], u = (e) => {
			if (e.nested) return;
			const t = Di(e.instruction);
			if (!t) return;
			const n = function(e) {
				if ("begin" !== e[0]?.fieldChar?.kind || "end" !== e.at(-1)?.fieldChar?.kind) return;
				let t = !1, n = !1;
				const r = [];
				for (let o = 0; o < e.length; o++) {
					const i = e[o];
					if (i.fieldChar) {
						if (i.fieldChar.fieldLock || i.fieldChar.dirty) return;
						if (0 === o || o === e.length - 1) continue;
						if ("separate" !== i.fieldChar.kind || t || !n) return;
						t = !0;
					} else if (void 0 !== i.fieldInstruction) {
						if (t) return;
						n = !0;
					} else {
						if (!t) return;
						r.push(i);
					}
				}
				return n && Fo(r) ? r : void 0;
			}(l.slice(e.beginIndex));
			if (!n) return;
			const r = n.map((e) => e.text).join("") || "1", o = n.find((e) => e.styles)?.styles ?? e.beginStyles;
			l.length = e.beginIndex, l.push({
				text: r,
				...o ? { styles: o } : {},
				field: t
			});
		}, d = (e, t) => {
			const n = Bn(e, "fldCharType"), r = Bn(e, "fldLock"), o = Bn(e, "dirty"), i = "true" === r || "1" === r || "on" === r, a = "true" === o || "1" === o || "on" === o;
			if ("begin" === n) {
				const n = c.length > 0;
				for (const e of c) e.nested = !0;
				let r;
				for (let t = 0; t < e.childNodes.length; t++) {
					const n = e.childNodes.item(t);
					1 === n?.nodeType && "ffData" === n.localName && "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === n.namespaceURI && (r = Hi(n));
				}
				l.push({
					text: "",
					fieldChar: {
						kind: "begin",
						...i ? { fieldLock: !0 } : {},
						...a ? { dirty: !0 } : {},
						...r ? { formField: r } : {}
					},
					...t ? { styles: t } : {}
				}), c.push({
					beginIndex: l.length - 1,
					instruction: "",
					nested: n,
					...t ? { beginStyles: t } : {}
				});
			} else if ("separate" === n) l.push({
				text: "",
				fieldChar: {
					kind: "separate",
					...i ? { fieldLock: !0 } : {},
					...a ? { dirty: !0 } : {}
				},
				...t ? { styles: t } : {}
			});
			else if ("end" === n) {
				l.push({
					text: "",
					fieldChar: {
						kind: "end",
						...i ? { fieldLock: !0 } : {},
						...a ? { dirty: !0 } : {}
					},
					...t ? { styles: t } : {}
				});
				const e = c.pop();
				e && u(e);
			}
		}, p = (e, t) => {
			const n = e.textContent ?? "";
			l.push({
				text: "",
				fieldInstruction: n,
				...t ? { styles: t } : {}
			});
			const r = c[c.length - 1];
			r && (r.instruction += n);
		};
		for (let f = 0; f < e.childNodes.length; f += 1) {
			const u = e.childNodes[f];
			if (u?.nodeType !== u.ELEMENT_NODE) continue;
			const h = u;
			if ("http://schemas.openxmlformats.org/officeDocument/2006/math" === h.namespaceURI && ("oMath" === h.localName || "oMathPara" === h.localName)) {
				l.push({
					text: "￼",
					math: na(h)
				});
				continue;
			}
			if ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== h.namespaceURI) continue;
			if ("bookmarkStart" === h.localName || "bookmarkEnd" === h.localName) {
				const e = Ta(h);
				if (!e) continue;
				l.push({
					text: "",
					bookmark: e
				});
				continue;
			}
			if ("commentRangeStart" === h.localName || "commentRangeEnd" === h.localName) {
				const e = Ca(h);
				if (!e) continue;
				l.push({
					text: "",
					comment: e
				});
				continue;
			}
			const m = _a(h);
			if (m) {
				l.push({
					text: "",
					revisionRangeMarker: m
				});
				continue;
			}
			const g = Aa(h);
			if (g) {
				const e = await Ra(h, t, n, r, o, i, a, s);
				for (const t of e) l.push({
					...t,
					revision: t.revision ?? g
				});
				continue;
			}
			if ("sdt" === h.localName) {
				const e = Ln(h, Cn, "sdtContent");
				if (!e) continue;
				const c = Ln(h, Cn, "sdtPr"), u = Ln(h, Cn, "sdtEndPr"), d = {
					groupId: G("sdt"),
					sdtPr: ia(c),
					...u ? { sdtEndPrXml: new b.XMLSerializer().serializeToString(u) } : {}
				}, p = await Ra(e, t, n, r, o, i, a, s);
				p.length || !d.sdtPr.dataBinding && !d.sdtPr.lock || p.push({ text: "" });
				for (const t of p) l.push({
					...t,
					sdtWrappers: [d, ...t.sdtWrappers ?? []]
				});
				continue;
			}
			if ("customXml" === h.localName) {
				const e = da(h), c = await Ra(h, t, n, r, o, i, a, s);
				for (const t of c) l.push({
					...t,
					customXmlWrappers: [e, ...t.customXmlWrappers ?? []]
				});
				continue;
			}
			if ("r" === h.localName) {
				const e = fo(Ln(h, Cn, "rPr"), i), t = Array.from(h.childNodes).filter((e) => 1 === e.nodeType && !("http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && "rPr" === e.localName)), u = t.map((e) => ({
					child: e,
					opaque: Ii(e)
				})), f = (e) => "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && [
					"t",
					"delText",
					"tab",
					"noBreakHyphen",
					"softHyphen",
					"br",
					"cr",
					"lastRenderedPageBreak"
				].includes(e.localName ?? ""), m = (e) => "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && [
					"drawing",
					"pict",
					"sym",
					"customXml",
					"bookmarkStart",
					"bookmarkEnd",
					"commentRangeStart",
					"commentRangeEnd"
				].includes(e.localName ?? "") || "http://schemas.openxmlformats.org/markup-compatibility/2006" === e.namespaceURI && "AlternateContent" === e.localName;
				if (u.some((e) => e.opaque) && (1 === t.length || !c.length && u.every((e) => e.opaque || f(e.child) || m(e.child)))) {
					let t = "";
					const i = a ? {
						...e,
						link: a
					} : e, c = () => {
						t.length && (l.push({
							text: t,
							...i ? { styles: { ...i } } : {}
						}), t = "");
					};
					for (const { child: e, opaque: a } of u) if (a) c(), l.push({
						text: "￼",
						opaque: a,
						...i ? { styles: { ...i } } : {}
					});
					else {
						if (m(e)) {
							c();
							const t = await Pa(h, n, r, o, s, [e]);
							for (const e of t.innerBookmarks ?? []) l.push({
								text: "",
								bookmark: e.marker
							});
							for (const e of t.innerComments ?? []) l.push({
								text: "",
								comment: e.marker
							});
							if (t.text.length || t.image || t.textBox) {
								const e = t.sym && !i?.fontFamily ? {
									...i,
									fontFamily: t.sym.font
								} : i;
								l.push({
									text: t.text,
									...t.image ? { image: t.image } : {},
									...t.textBox ? { textBox: t.textBox } : {},
									...t.sym ? { sym: t.sym } : {},
									...e ? { styles: { ...e } } : {}
								});
							}
							continue;
						}
						switch (e.localName) {
							case "t":
							case "delText":
								t += e.textContent ?? "";
								break;
							case "tab":
								t += "	";
								break;
							case "noBreakHyphen":
								t += "‑";
								break;
							case "softHyphen":
								t += "­";
								break;
							case "cr":
								t += "\n";
								break;
							case "br": {
								const n = Bn(e, "type");
								t += "page" === n ? "\f" : "column" === n ? "\v" : "\n";
								break;
							}
						}
					}
					c();
					continue;
				}
				if (Rn(h, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "fldChar").length > 0 || Rn(h, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "instrText").length > 0 || Rn(h, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "delInstrText").length > 0) {
					for (let t = 0; t < h.childNodes.length; t += 1) {
						const i = h.childNodes[t];
						if (i?.nodeType !== i.ELEMENT_NODE) continue;
						const a = i;
						if ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" === a.namespaceURI) {
							if ("fldChar" === a.localName) d(a, e);
							else if ("instrText" === a.localName || "delInstrText" === a.localName) p(a, e);
							else if (f(a)) {
								const t = await Pa(h, n, r, o, s, [a]);
								t.text.length && l.push({
									text: t.text,
									...e ? { styles: { ...e } } : {}
								});
							}
						}
					}
					continue;
				}
				const g = Ln(h, Cn, "footnoteReference");
				if (g) {
					const t = Bn(g, "id");
					if (!t) continue;
					const n = Bn(g, "customMarkFollows");
					let r = e;
					(r ??= {}).styleId ??= "footnoteReference", void 0 === r.superscript && (r.superscript = !0), l.push({
						text: "?",
						styles: r,
						footnoteReference: {
							docxId: t,
							...n ? { customMark: n } : {}
						}
					});
					continue;
				}
				const w = Ln(h, Cn, "endnoteReference");
				if (w) {
					const t = Bn(w, "id");
					if (!t) continue;
					const n = Bn(w, "customMarkFollows");
					let r = e;
					(r ??= {}).styleId ??= "endnoteReference", void 0 === r.superscript && (r.superscript = !0), l.push({
						text: "?",
						styles: r,
						endnoteReference: {
							docxId: t,
							...n ? { customMark: n } : {}
						}
					});
					continue;
				}
				const { text: b, image: v, textBox: y, innerBookmarks: x, innerComments: k, sym: S } = await Pa(h, n, r, o, s);
				let N = e;
				S && !N?.fontFamily && ((N ??= {}).fontFamily = S.font), a && ((N ??= {}).link = a);
				const E = [...(x ?? []).map((e) => ({
					offset: e.offset,
					run: {
						text: "",
						bookmark: e.marker
					}
				})), ...(k ?? []).map((e) => ({
					offset: e.offset,
					run: {
						text: "",
						comment: e.marker
					}
				}))];
				if (E.length > 0 && !v && !y) {
					E.sort((e, t) => e.offset - t.offset);
					let e = 0;
					for (const n of E) {
						const t = b.slice(e, n.offset);
						t.length > 0 && l.push({
							text: t,
							...N ? { styles: N } : {}
						}), l.push(n.run), e = n.offset;
					}
					const t = b.slice(e);
					t.length > 0 && l.push({
						text: t,
						...N ? { styles: N } : {}
					});
					continue;
				}
				if (0 === b.length && !v && !y) continue;
				if (l.push({
					text: b,
					...v ? { image: v } : {},
					...y ? { textBox: y } : {},
					...S ? { sym: S } : {},
					...N ? { styles: N } : {}
				}), x) for (const n of x) l.push({
					text: "",
					bookmark: n.marker
				});
				continue;
			}
			if ("fldSimple" === h.localName) {
				const e = h.getAttribute("w:instr") ?? h.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", "instr") ?? h.getAttribute("instr") ?? "", u = Di(e), d = await Ra(h, t, n, r, o, i, a, s), p = Bn(h, "fldLock"), f = Bn(h, "dirty"), m = "true" === p || "1" === p || "on" === p, g = "true" === f || "1" === f || "on" === f;
				if (!u || m || g || c.length || !Fo(d)) {
					for (const e of c) e.nested = !0;
					l.push({
						text: "",
						fieldChar: {
							kind: "begin",
							...m ? { fieldLock: !0 } : {},
							...g ? { dirty: !0 } : {}
						}
					}), l.push({
						text: "",
						fieldInstruction: e
					}), l.push({
						text: "",
						fieldChar: { kind: "separate" }
					}), l.push(...d), l.push({
						text: "",
						fieldChar: { kind: "end" }
					});
				} else {
					const e = d.map((e) => e.text).join("") || "1", t = d.find((e) => e.styles)?.styles;
					l.push({
						text: e,
						styles: t,
						field: u
					});
				}
				continue;
			}
			if ("hyperlink" === h.localName) {
				let e = r.get(h.getAttribute("r:id") ?? h.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") ?? "") ?? null;
				if (!e) {
					const t = Bn(h, "anchor");
					t && (e = `#${t}`);
				}
				l.push(...await Ra(h, t, n, r, o, i, e, s));
			}
		}
		return l;
	}
	const Ma = "http://schemas.openxmlformats.org/wordprocessingml/2006/main", Da = /<w:rPr(?:\s|\/|>)/, La = /<w:pPr(?:\s|\/|>)/;
	function Oa(e) {
		if (Array.isArray(e)) return e.map(Oa);
		if (!e || "object" != typeof e) return e;
		const t = e, n = function(e) {
			return "string" == typeof e.kind || "string" == typeof e.type || Array.isArray(e.runs) || Array.isArray(e.rows) || Array.isArray(e.cells) || Array.isArray(e.blocks);
		}(t), r = {};
		for (const [o, i] of Object.entries(t).sort(([e], [t]) => e.localeCompare(t))) void 0 === i || "id" === o && n || "ooxmlSource" === o || o.startsWith("__") || (r[o] = Oa(i));
		return r;
	}
	function Fa(e) {
		return JSON.stringify(Oa(e)) ?? "undefined";
	}
	function Ba(e) {
		return /\br:(?:id|embed|link)\s*=/.test(e);
	}
	function Ua(e, t) {
		const n = [];
		for (let r = 0; r < e.childNodes.length; r += 1) {
			const o = e.childNodes[r];
			o?.nodeType === o.ELEMENT_NODE && o.namespaceURI === Ma && o.localName === t && n.push(o);
		}
		return n;
	}
	function za(e, t) {
		return Ua(e, t)[0];
	}
	function ja(e) {
		return e ? new b.XMLSerializer().serializeToString(e) : void 0;
	}
	function Ha(e) {
		return Fa(e);
	}
	function qa(e) {
		return Fa({
			...e,
			text: void 0
		});
	}
	function Wa(e, t) {
		e.ooxmlSource = {
			xml: t,
			semanticSignature: Ha(e),
			structureSignature: qa(e)
		};
	}
	function Xa(e) {
		return e.ooxmlSource;
	}
	function Va(e) {
		return Fa(e);
	}
	function Ga(e) {
		return Fa({
			style: e.style,
			list: e.list,
			numberingRevision: e.numberingRevision
		});
	}
	function Za(e) {
		return e.ooxmlSource;
	}
	function Ya(e) {
		return Fa(e);
	}
	function Ja(e) {
		return Fa({ style: e.style });
	}
	function Qa(e) {
		return Fa({
			gridCols: e.gridCols,
			gridRevision: e.gridRevision
		});
	}
	function Ka(e) {
		return Fa({
			isHeader: e.isHeader,
			style: e.style,
			conditionalStyle: e.conditionalStyle
		});
	}
	function es(e) {
		return Fa({
			propertyExceptions: e.propertyExceptions,
			tblPrExChangeXml: e.tblPrExChangeXml
		});
	}
	function ts(e) {
		return Fa({
			colSpan: e.colSpan,
			rowSpan: e.rowSpan,
			vMerge: e.vMerge,
			style: e.style,
			conditionalStyle: e.conditionalStyle,
			mergeRevisionState: e.mergeRevisionState
		});
	}
	function ns(e) {
		return e.ooxmlSource;
	}
	function rs(e, t) {
		const n = ja(za(t, "tblPr")), r = ja(za(t, "tblGrid")), o = Ua(t, "tr");
		return o.length === e.rows.length && o.forEach((t, n) => {
			const r = e.rows[n];
			(function(e, t) {
				const n = {};
				t.rowPropertiesXml && (n.rowProperties = {
					xml: t.rowPropertiesXml,
					semanticSignature: Ka(e)
				}), t.propertyExceptionsXml && (n.propertyExceptions = {
					xml: t.propertyExceptionsXml,
					semanticSignature: es(e)
				}), (n.rowProperties || n.propertyExceptions) && (e.ooxmlSource = n);
			})(r, {
				rowPropertiesXml: ja(za(t, "trPr")),
				propertyExceptionsXml: ja(za(t, "tblPrEx"))
			});
			const o = Ua(t, "tc");
			o.length === r.cells.length && o.forEach((e, t) => {
				const n = ja(za(e, "tcPr"));
				n && function(e, t) {
					e.ooxmlSource = { cellProperties: {
						xml: t,
						semanticSignature: ts(e)
					} };
				}(r.cells[t], n);
			});
		}), {
			tablePropertiesXml: n,
			tableGridXml: r
		};
	}
	function os(e) {
		return e.ooxmlSource;
	}
	function is(e, t, n) {
		const r = new b.XMLSerializer(), o = function(e, t) {
			const n = t.serializeToString(e.cloneNode(!1)), r = n.indexOf(">");
			if (r < 0) return;
			const o = n.slice(0, r + 1), i = e.tagName;
			return o.slice(`<${i}`.length, o.endsWith("/>") ? -2 : -1).trim() || void 0;
		}(e, r), i = t ? Ln(t, Cn, "sectPr") : null, a = i ? void 0 : r.serializeToString(e), s = t && !i ? r.serializeToString(t) : void 0, l = function(e, t) {
			const n = [], r = (e) => {
				for (let o = 0; o < e.childNodes.length; o += 1) {
					const i = e.childNodes[o];
					if (i?.nodeType !== i.ELEMENT_NODE) continue;
					const a = i;
					"http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== a.namespaceURI || "r" !== a.localName ? ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== a.namespaceURI || "pPr" !== a.localName && "p" !== a.localName && "tbl" !== a.localName && "txbxContent" !== a.localName) && r(a) : n.push(t.serializeToString(a));
				}
			};
			return r(e), n;
		}(e, r), c = n.some((e) => e.opaque) || l.length !== n.length ? void 0 : l;
		if (a || o || s || c) return {
			...a ? { xml: a } : {},
			...o ? { attributes: o } : {},
			...s ? { paragraphPropertiesXml: s } : {},
			...c ? { runXml: c } : {}
		};
	}
	function as(e) {
		const t = {
			id: G("run"),
			text: e.text
		};
		let n;
		e.styles && (t.styles = { ...e.styles }), e.revision && (t.revision = { ...e.revision }), e.revisionRangeMarker && (t.revisionRangeMarker = { ...e.revisionRangeMarker }), e.sdtWrappers?.length && (t.sdtWrappers = [...e.sdtWrappers]), e.customXmlWrappers?.length && (t.customXmlWrappers = [...e.customXmlWrappers]), n = e.fieldChar ? {
			...t,
			kind: "fieldChar",
			fieldChar: { ...e.fieldChar }
		} : void 0 !== e.fieldInstruction ? {
			...t,
			kind: "fieldInstruction",
			fieldInstruction: e.fieldInstruction
		} : e.field ? {
			...t,
			kind: "field",
			field: { ...e.field }
		} : e.opaque ? {
			...t,
			text: "￼",
			kind: "opaque",
			opaque: e.opaque
		} : e.textBox ? {
			...t,
			kind: "textBox",
			textBox: e.textBox
		} : e.image ? {
			...t,
			kind: "image",
			image: e.image
		} : e.sym ? {
			...t,
			kind: "sym",
			sym: { ...e.sym }
		} : e.math ? {
			...t,
			text: "￼",
			kind: "math",
			math: e.math
		} : {
			...t,
			kind: "text"
		};
		const r = n;
		return e.footnoteReference && (r.__importedFootnoteRef = { ...e.footnoteReference }), e.endnoteReference && (r.__importedEndnoteRef = { ...e.endnoteReference }), e.bookmark && (r.__importedBookmark = { ...e.bookmark }), e.comment && (r.__importedComment = { ...e.comment }), r;
	}
	function ss(e, t, n, r, o, i) {
		const a = e.length > 0 ? e.map(as) : [{
			id: G("run"),
			text: "",
			kind: "text",
			...o ? { styles: { ...o } } : {}
		}], s = {
			id: G("paragraph"),
			type: "paragraph",
			runs: a
		};
		s.style = t ? { ...t } : void 0;
		for (const l of s.runs) l.styles = po(l.styles, s.style?.styleId);
		if (s.list = n ? { ...n } : void 0, s.numberingRevision = r ? { ...r } : void 0, i?.runXml?.length === s.runs.length) for (let l = 0; l < s.runs.length; l += 1) Wa(s.runs[l], i.runXml[l]);
		return i && function(e, t) {
			const n = {};
			t.xml && (n.xml = t.xml, n.semanticSignature = Va(e)), t.attributes && (n.attributes = t.attributes), t.paragraphPropertiesXml && (n.paragraphProperties = {
				xml: t.paragraphPropertiesXml,
				semanticSignature: Ga(e)
			}), (n.xml || n.attributes || n.paragraphProperties) && (e.ooxmlSource = n);
		}(s, i), s;
	}
	function ls(e) {
		return e.some((e) => e.image || e.textBox || e.field || e.fieldChar || void 0 !== e.fieldInstruction || e.bookmark || e.comment || e.revisionRangeMarker || e.text.replace(/\s/g, "").length > 0);
	}
	async function cs(e, t, n, r, o, i, a, s) {
		const l = Ln(e, Cn, "pPr"), c = await Ra(e, t, n, r, o, i, void 0, a), u = Ao(_o(l, i.colors)), d = fo(Ln(l, Cn, "rPr"), i), p = Kr(l, t), f = p?.list, h = function(e) {
			if (!e) return;
			const n = Ln(Ln(e, Cn, "numPr"), Cn, "numberingChange"), r = jr(n);
			if (!r) return;
			const o = Bn(n, "original") ?? void 0;
			return {
				...r,
				...void 0 !== o ? { original: o } : {}
			};
		}(l);
		let m = u;
		if (p?.indent) {
			const { left: e, hanging: t } = p.indent, n = u ?? {};
			m = {
				...n,
				...void 0 === n.indentLeft && void 0 !== e ? { indentLeft: e } : {},
				...void 0 === n.indentHanging && void 0 !== t ? { indentHanging: t } : {}
			};
		}
		const g = $o(s ? {
			...s,
			...m ?? {}
		} : m), w = function(e, t) {
			const n = Ln(e, Cn, "framePr");
			if (!n) return null;
			const r = Bn(n, "dropCap");
			if (!r || "none" === r) return null;
			const o = t.map((e) => e.text).join("");
			if (0 === o.length) return null;
			const i = Number(Bn(n, "lines"));
			return {
				text: o,
				lines: Number.isFinite(i) && i > 0 ? i : 3,
				type: "margin" === r ? "margin" : "drop",
				style: t[0]?.styles
			};
		}(l, c);
		if (w) return {
			paragraphs: [],
			pageBreakAfter: !1,
			dropCapFrame: w
		};
		const { segments: b, hasPageBreak: v } = function(e) {
			const t = [[]];
			let n = !1;
			const r = (e, n) => {
				(0 !== n.length || e.image || e.textBox || e.field || e.fieldChar || void 0 !== e.fieldInstruction || e.bookmark || e.comment || e.revisionRangeMarker || e.sdtWrappers?.length) && t[t.length - 1].push({
					...e,
					text: n
				});
			};
			for (const o of e) {
				if (!o.text.includes("\f")) {
					r(o, o.text);
					continue;
				}
				const e = o.text.split("\f");
				e.forEach((i, a) => {
					r(o, i), a < e.length - 1 && (n = !0, t.push([]));
				});
			}
			return {
				segments: t,
				hasPageBreak: n
			};
		}(c);
		if (!v) return {
			paragraphs: [ss(c, g, f, h, d, is(e, l, c))],
			pageBreakAfter: !1
		};
		const y = [];
		let x = !1;
		for (let k = 0; k < b.length; k += 1) {
			const e = b[k];
			if (k > 0 && (x = !0), !ls(e)) continue;
			const t = x ? {
				...g ?? {},
				pageBreakBefore: !0
			} : g;
			y.push(ss(e, t, f, h, d)), x = !1;
		}
		return {
			paragraphs: y,
			pageBreakAfter: x
		};
	}
	async function us(e, t, n, r, o, i, a, s) {
		return (await cs(e, t, n, r, o, i, a, s)).paragraphs[0] ?? K([{ text: "" }]);
	}
	function ds(e, t, n, r) {
		for (const o of Tn(e)) {
			if ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== o.namespaceURI) continue;
			if (o.localName === t) {
				r.push({
					element: o,
					...n.length > 0 ? { sdtWrappers: n } : {}
				});
				continue;
			}
			if ("sdt" !== o.localName) continue;
			const e = Ln(o, Cn, "sdtContent");
			if (!e) continue;
			const i = Ln(o, Cn, "sdtPr"), a = Ln(o, Cn, "sdtEndPr"), s = {
				groupId: G("sdt"),
				sdtPr: ia(i),
				...a ? { sdtEndPrXml: new b.XMLSerializer().serializeToString(a) } : {}
			};
			ds(e, t, [...n, s], r);
		}
	}
	function ps(e, t) {
		const n = [];
		return ds(e, t, [], n), n;
	}
	function fs(e, t) {
		if (!t.every((e) => "paragraph" === e.type)) return;
		const n = Rn(e, Cn, "p");
		n.length === t.length && function(e, t) {
			const n = (e) => e.style ??= {}, r = e.length - 1;
			for (let o = 0; o < e.length; o += 1) {
				const i = t[o];
				i && (0 === o && i.before && (n(e[o]).spacingBefore = 0), o === r && i.after && (n(e[o]).spacingAfter = 0));
			}
			for (let o = 0; o < r; o += 1) {
				if (!t[o]?.after || !t[o + 1]?.before) continue;
				const r = n(e[o]), i = n(e[o + 1]);
				(r.spacingAfter ?? 0) >= (i.spacingBefore ?? 0) ? i.spacingBefore = 0 : r.spacingAfter = 0;
			}
		}(t, n.map((e) => function(e) {
			const t = Ln(e, Cn, "spacing");
			return {
				before: jn(Bn(t, "beforeAutospacing")),
				after: jn(Bn(t, "afterAutospacing"))
			};
		}(Ln(e, Cn, "pPr"))));
	}
	function hs(e) {
		const t = e.style?.revision, n = "merge" === t?.type ? t.previous?.vMerge : void 0;
		if (!t || "merge" !== t.type || !n) return;
		const r = e.style ? {
			...e.style,
			revision: void 0
		} : void 0, o = {
			...e,
			blocks: "continue" === n ? [] : e.blocks,
			vMerge: n,
			rowSpan: void 0,
			style: r,
			mergeRevisionState: void 0
		};
		e.mergeRevisionState = {
			revisionId: t.id,
			orientation: "vertical",
			currentCellCount: 1,
			previousCells: [o]
		};
	}
	async function ms(e, t, n, r, o, i, a, s) {
		const l = [], c = Ln(e, Cn, "tblGrid");
		if (c) for (const b of Rn(c, Cn, "gridCol")) {
			const e = pr(Bn(b, "w"));
			void 0 !== e && l.push(e);
		}
		const u = Ln(c, Cn, "tblGridChange"), d = Ln(e, Cn, "tblPr"), p = Bn(Ln(d, Cn, "tblStyle"), "val"), f = ko(d, p ?? void 0), h = function(e) {
			const t = Ln(e, Cn, "tblLook"), n = (e) => {
				const n = Bn(t, e);
				return null === n || "" === n ? void 0 : jn(n);
			}, r = Bn(t, "val"), o = r ? Number.parseInt(r, 16) : NaN, i = (e) => Number.isFinite(o) ? 0 !== (o & e) : void 0;
			return {
				firstRow: n("firstRow") ?? i(32) ?? !0,
				lastRow: n("lastRow") ?? i(64) ?? !1,
				firstCol: n("firstColumn") ?? i(128) ?? !0,
				lastCol: n("lastColumn") ?? i(256) ?? !1,
				noHBand: n("noHBand") ?? i(512) ?? !1,
				noVBand: n("noVBand") ?? i(1024) ?? !1
			};
		}(d), m = ps(e, "tr"), g = [];
		for (let v = 0; v < m.length; v += 1) {
			const e = m[v], t = e.element, n = Ln(t, Cn, "trPr"), r = bo(n), o = ps(t, "tc"), s = [];
			for (let p = 0; p < o.length; p += 1) {
				const e = o[p], t = e.element, n = Ln(t, Cn, "tcPr"), r = await a(t);
				fs(t, r);
				const l = No(n);
				if ("continue" === Io(n) && s.length > 0) {
					const e = s[s.length - 1];
					e.colSpan = (e.colSpan ?? 1) + l;
					continue;
				}
				const c = Eo(n), u = To(n, void 0, i.colors), d = ee(r.length > 0 ? r : [K([{ text: "" }])], l, "restart" === c ? {
					rowSpan: 1,
					vMerge: c
				} : c ? { vMerge: c } : void 0);
				u && (d.style = u), d.conditionalStyle = bo(n), e.sdtWrappers?.length && (d.sdtWrappers = [...e.sdtWrappers]);
				const f = zn(t);
				f && (d.extAttributes = f), hs(d), "continue" === c && (d.blocks = []), s.push(d);
			}
			const l = te(s, Co(t) ? { isHeader: !0 } : void 0), c = So(n);
			c && (l.style = c), l.conditionalStyle = r, e.sdtWrappers?.length && (l.sdtWrappers = [...e.sdtWrappers]);
			const u = zn(t);
			u && (l.extAttributes = u);
			const d = Ln(t, Cn, "tblPrEx");
			if (d) {
				const e = ko(d);
				e && (l.propertyExceptions = e);
				const t = Ln(d, Cn, "tblPrExChange");
				if (t) {
					const e = yo(t);
					e && (l.propertyExceptionsRevision = e), l.tblPrExChangeXml = new b.XMLSerializer().serializeToString(t);
				}
			}
			g.push(l);
		}
		for (let b = 0; b < g.length; b += 1) {
			const e = g[b];
			for (let t = 0; t < e.cells.length; t += 1) {
				const n = e.cells[t];
				if ("restart" !== n.vMerge) continue;
				let r = 1;
				for (let e = b + 1; e < g.length; e += 1) {
					const n = g[e].cells[t];
					if (!n || "continue" !== n.vMerge) break;
					r += 1;
				}
				r > 1 && (n.rowSpan = r);
			}
		}
		const w = function(e, t) {
			return {
				id: G("table"),
				type: "table",
				rows: e,
				gridCols: t
			};
		}(g, l.length > 0 ? l : void 0);
		if (f && (w.style = f), w.style ? w.style.tblLook = h : p && (w.style = { tblLook: h }), u) {
			const e = Ln(u, Cn, "tblGrid"), t = e ? Rn(e, Cn, "gridCol").map((e) => pr(Bn(e, "w"))).filter((e) => void 0 !== e) : [], n = Bn(u, "date"), r = n ? Date.parse(n) : NaN;
			w.gridRevision = {
				id: Bn(u, "id") ?? "revision:grid",
				author: Bn(u, "author") ?? "Unknown",
				date: Number.isFinite(r) ? r : 0,
				type: "grid",
				previous: t
			};
		}
		return function(e, t) {
			let n = "string" == typeof t ? { xml: t } : t;
			if ("string" == typeof t) {
				const r = new b.DOMParser().parseFromString(t, "application/xml").documentElement;
				r?.namespaceURI === Ma && "tbl" === r.localName && (n = {
					...n,
					...rs(e, r)
				});
			}
			const r = {
				xml: n.xml,
				semanticSignature: Ya(e)
			};
			n.tablePropertiesXml && (r.tableProperties = {
				xml: n.tablePropertiesXml,
				semanticSignature: Ja(e)
			}), n.tableGridXml && (r.tableGrid = {
				xml: n.tableGridXml,
				semanticSignature: Qa(e)
			}), e.ooxmlSource = r;
		}(w, new b.XMLSerializer().serializeToString(e)), w;
	}
	async function gs(e, t, n, r, o, i, a) {
		if ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== e.namespaceURI) return [];
		if ("p" === e.localName) return (await cs(e, t, n, r, o, i, a)).paragraphs;
		if ("tbl" === e.localName) return [await ms(e, 0, 0, 0, 0, i, a)];
		if ("sdt" === e.localName) return ws(e, t, n, r, o, i, a);
		if ("customXml" === e.localName) {
			const s = da(e), l = [];
			for (let c = 0; c < e.childNodes.length; c += 1) {
				const s = e.childNodes[c];
				s?.nodeType === s.ELEMENT_NODE && l.push(...await gs(s, t, n, r, o, i, a));
			}
			for (const e of l) e.customXmlWrappers = [s, ...e.customXmlWrappers ?? []];
			return l;
		}
		return [];
	}
	async function ws(e, t, n, r, o, i, a) {
		const s = Ln(e, Cn, "sdtPr"), l = Ln(e, Cn, "sdtEndPr"), c = {
			groupId: G("sdt"),
			sdtPr: ia(s),
			...l ? { sdtEndPrXml: new b.XMLSerializer().serializeToString(l) } : {}
		}, u = Ln(e, Cn, "sdtContent"), d = [];
		if (u) for (let p = 0; p < u.childNodes.length; p += 1) {
			const e = u.childNodes[p];
			e?.nodeType === e.ELEMENT_NODE && d.push(...await gs(e, t, n, r, o, i, a));
		}
		for (const p of d) p.sdtWrappers = [c, ...p.sdtWrappers ?? []];
		return d;
	}
	function bs(e, t, n, r, o) {
		return (i) => async function(e, t, n, r, o, i) {
			const a = bs(t, n, r, o, i), s = [];
			for (let l = 0; l < e.childNodes.length; l += 1) {
				const c = e.childNodes[l];
				c?.nodeType === c.ELEMENT_NODE && s.push(...await gs(c, t, n, r, o, i, a));
			}
			return s;
		}(i, e, t, n, r, o);
	}
	async function vs(e, t, n, r, o, i, a) {
		if (!e) return [];
		const s = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
		if (!s) return [];
		const l = bs(t, n, r, o, i), c = [];
		for (let u = 0; u < s.childNodes.length; u += 1) {
			const e = s.childNodes[u];
			if (e?.nodeType !== e.ELEMENT_NODE) continue;
			const a = e;
			"p" === a.localName && "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === a.namespaceURI ? c.push(await us(a, t, n, r, o, i, l)) : "tbl" === a.localName && "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === a.namespaceURI && c.push(await ms(a, 0, 0, 0, 0, i, l));
		}
		return c;
	}
	const ys = /* @__PURE__ */ new Set([
		"separator",
		"continuationSeparator",
		"continuationNotice"
	]);
	async function xs(e, t, n, r, o, i, a, s) {
		const l = {
			byDocxId: /* @__PURE__ */ new Map(),
			notes: { items: {} }
		};
		if (!t) return l;
		const c = new b.DOMParser().parseFromString(t, "application/xml").documentElement;
		if (!c) return l;
		const u = {}, d = /* @__PURE__ */ new Map();
		let p, f;
		const h = Rn(c, Cn, e);
		let m = 0;
		const g = bs(n, r, o, i, a);
		for (const w of h) {
			const t = Bn(w, "id") ?? "", s = Bn(w, "type") ?? "", l = [];
			for (let e = 0; e < w.childNodes.length; e += 1) {
				const t = w.childNodes[e];
				if (t?.nodeType !== t.ELEMENT_NODE) continue;
				const s = t;
				"http://schemas.openxmlformats.org/wordprocessingml/2006/main" === s.namespaceURI && ("p" === s.localName ? l.push(await us(s, n, r, o, i, a, g)) : "tbl" === s.localName && l.push(await ms(s, 0, 0, 0, 0, a, g)));
			}
			if (ys.has(s)) {
				"separator" === s ? p = l : "continuationSeparator" === s && (f = l);
				continue;
			}
			if (("-1" === t || "0" === t) && 0 === l.length) continue;
			m += 1;
			const c = `${e}:imported:${m}`, h = Number.parseInt(t, 10), b = {
				id: c,
				blocks: l.length > 0 ? l : [],
				docxId: Number.isFinite(h) ? h : void 0
			};
			u[c] = b, t && d.set(t, b);
		}
		return {
			byDocxId: d,
			notes: {
				items: u,
				separator: p,
				continuationSeparator: f
			},
			separator: p,
			continuationSeparator: f
		};
	}
	function* ks(e, t) {
		const n = Oe(e);
		for (const r of n) {
			const e = [
				r.header ?? [],
				r.firstPageHeader ?? [],
				r.evenPageHeader ?? [],
				r.blocks,
				r.footer ?? [],
				r.firstPageFooter ?? [],
				r.evenPageFooter ?? []
			];
			for (const n of e) for (const e of n) for (const n of Be(e)) for (const e of n.runs) e.kind === t && (yield {
				paragraph: n,
				run: e
			});
		}
	}
	function Ss(e, t, n) {
		if (!e) return {
			blocks: e,
			changed: !1
		};
		let r = !1;
		const o = e.map((e) => {
			switch (e.type) {
				case "paragraph": {
					const o = function(e, t, n) {
						let r = !1;
						const o = e.runs.map((e) => {
							const o = t.getRef(e);
							if (!o) return e;
							const i = n.get(o.id);
							return void 0 === i || e.text === i ? e : (r = !0, {
								...e,
								text: i
							});
						});
						return r ? {
							...e,
							runs: o
						} : e;
					}(e, t, n);
					return o !== e && (r = !0), o;
				}
				case "table": {
					let o = !1;
					const i = e.rows.map((e) => {
						let r = !1;
						const i = e.cells.map((e) => {
							const o = Ss(e.blocks, t, n);
							return o.changed && o.blocks ? (r = !0, {
								...e,
								blocks: o.blocks
							}) : e;
						});
						return r ? (o = !0, {
							...e,
							cells: i
						}) : e;
					});
					return o ? (r = !0, {
						...e,
						rows: i
					}) : e;
				}
				default: return fe(e, "block");
			}
		});
		return {
			blocks: r ? o : e,
			changed: r
		};
	}
	function Ns(e, t, n) {
		const r = t.settings?.numberFormat ?? "decimal", o = t.settings?.startAt ?? 1, i = /* @__PURE__ */ new Set(), a = /* @__PURE__ */ new Map();
		let s = o - 1;
		for (const { run: p } of ks(e, n.runKind)) {
			const e = n.getRef(p);
			e && (i.add(e.id), e.customMark ? a.set(e.id, e.customMark) : a.has(e.id) || (s += 1, a.set(e.id, n.formatMarker(s, r))));
		}
		let l = !1;
		const c = Oe(e).map((e) => {
			const t = Ss(e.blocks, n, a), r = Ss(e.header, n, a), o = Ss(e.firstPageHeader, n, a), i = Ss(e.evenPageHeader, n, a), s = Ss(e.footer, n, a), c = Ss(e.firstPageFooter, n, a), u = Ss(e.evenPageFooter, n, a);
			return t.changed || r.changed || o.changed || i.changed || s.changed || c.changed || u.changed ? (l = !0, {
				...e,
				blocks: t.blocks ?? e.blocks,
				header: r.blocks,
				firstPageHeader: o.blocks,
				evenPageHeader: i.blocks,
				footer: s.blocks,
				firstPageFooter: c.blocks,
				evenPageFooter: u.blocks
			}) : e;
		}), u = {};
		let d = !1;
		for (const [p, f] of Object.entries(t.items)) i.has(p) || void 0 !== f.docxId ? u[p] = f : d = !0;
		return {
			sections: c,
			sectionsChanged: l,
			nextItems: u,
			itemsChanged: d
		};
	}
	const Es = [
		"*",
		"†",
		"‡",
		"§",
		"¶",
		"#"
	];
	function Is(e, t = "decimal") {
		switch (t) {
			case "lowerRoman":
			case "upperRoman":
			case "lowerLetter":
			case "upperLetter": return pn(e, t, "en-US");
			case "symbol": {
				const t = (e - 1) % Es.length, n = Math.floor((e - 1) / Es.length) + 1;
				return Es[t].repeat(n);
			}
			default: return String(e);
		}
	}
	const Ts = {
		runKind: "footnoteReference",
		getRef: (e) => {
			const t = he(e);
			return t ? {
				id: t.footnoteId,
				customMark: t.customMark
			} : void 0;
		},
		formatMarker: Is
	};
	const Cs = {
		runKind: "endnoteReference",
		getRef: (e) => {
			const t = me(e);
			return t ? {
				id: t.endnoteId,
				customMark: t.customMark
			} : void 0;
		},
		formatMarker: Is
	};
	const $s = /* @__PURE__ */ new Set(["_GoBack"]);
	function As(e, t, n) {
		if ("paragraph" === e.type) {
			let r = 0;
			const o = [];
			for (const i of e.runs) {
				const a = i.__importedBookmark;
				a ? (t.push({
					marker: a,
					anchor: {
						paragraphId: e.id,
						offset: r,
						seq: n.value
					}
				}), n.value += 1) : (r += i.text.length, o.push(i));
			}
			o.length !== e.runs.length && (e.runs = o.length > 0 ? o : [J("")]);
			return;
		}
		for (const r of e.rows) for (const e of r.cells) for (const r of e.blocks) As(r, t, n);
	}
	function _s(e) {
		const t = [], n = { value: 0 }, r = (e) => {
			e?.forEach((e) => As(e, t, n));
		};
		for (const c of e) r(c.blocks), r(c.header), r(c.firstPageHeader), r(c.evenPageHeader), r(c.footer), r(c.firstPageFooter), r(c.evenPageFooter);
		if (0 === t.length) return;
		const o = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map();
		for (const c of t) {
			const e = "start" === c.marker.kind ? o : i, t = e.get(c.marker.docxId);
			t ? t.push(c) : e.set(c.marker.docxId, [c]);
		}
		const a = {}, s = [], l = t.filter((e) => "start" === e.marker.kind);
		for (const c of l) {
			const { marker: e, anchor: t } = c, n = e.name;
			if (!n || $s.has(n)) continue;
			const r = Number.parseInt(e.docxId, 10), o = i.get(e.docxId)?.shift(), l = Z(), u = {
				id: l,
				name: n,
				start: t
			};
			n.startsWith("_") && (u.hidden = !0), Number.isNaN(r) || (u.docxIdHint = r), void 0 !== e.colFirst && (u.colFirst = e.colFirst), void 0 !== e.colLast && (u.colLast = e.colLast), o && (u.end = o.anchor), a[l] = u, s.push(l);
		}
		return 0 !== s.length ? {
			items: a,
			order: s
		} : void 0;
	}
	function Ps(e, t, n) {
		if ("paragraph" === e.type) {
			let r = 0;
			const o = [];
			for (const i of e.runs) {
				const a = i.__importedComment;
				a ? (t.push({
					marker: a,
					anchor: {
						paragraphId: e.id,
						offset: r,
						seq: n.value
					}
				}), n.value += 1) : (r += i.text.length, o.push(i));
			}
			o.length !== e.runs.length && (e.runs = o.length > 0 ? o : [J("")]);
			return;
		}
		for (const r of e.rows) for (const e of r.cells) for (const r of e.blocks) Ps(r, t, n);
	}
	function Rs(e) {
		const t = [], n = { value: 0 }, r = (e) => {
			e?.forEach((e) => Ps(e, t, n));
		};
		for (const i of e) r(i.blocks), r(i.header), r(i.firstPageHeader), r(i.evenPageHeader), r(i.footer), r(i.firstPageFooter), r(i.evenPageFooter);
		const o = /* @__PURE__ */ new Map();
		for (const { marker: i, anchor: a } of t) {
			const e = o.get(i.docxId) ?? {};
			"start" === i.kind ? e.start = a : e.end = a, o.set(i.docxId, e);
		}
		return o;
	}
	function Ms(e) {
		return "paragraph" === e.type ? ke(e) : e.rows.map((e) => e.cells.map((e) => Ds(e.blocks)).join("	")).join("\n");
	}
	function Ds(e) {
		return e.map(Ms).join("\n");
	}
	const Ls = "http://schemas.microsoft.com/office/word/2012/wordml";
	function Os(e) {
		let t = "";
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			if (r?.nodeType !== r.ELEMENT_NODE) continue;
			const o = r;
			if ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" === o.namespaceURI) {
				if ("t" === o.localName) {
					t += o.textContent ?? "";
					continue;
				}
				if ("tab" === o.localName) {
					t += "	";
					continue;
				}
				if ("br" === o.localName || "cr" === o.localName) {
					t += "\n";
					continue;
				}
			}
			t += Os(o);
		}
		return t;
	}
	function Fs(e) {
		if (!e) return;
		const t = Date.parse(e);
		return Number.isNaN(t) ? void 0 : t;
	}
	async function Bs(e, t, n) {
		const r = /* @__PURE__ */ new Map();
		if (!e) return r;
		const o = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
		if (!o) return r;
		const i = function(e) {
			const t = /* @__PURE__ */ new Map();
			if (!e) return t;
			const n = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
			if (!n) return t;
			for (const r of Rn(n, Ls, "commentEx")) {
				const e = r.getAttributeNS(Ls, "paraId");
				if (!e) continue;
				const n = r.getAttributeNS(Ls, "done"), o = r.getAttributeNS(Ls, "paraIdParent") || void 0;
				t.set(e, {
					resolved: "1" === n || "true" === n,
					...o ? { parentParaId: o } : {}
				});
			}
			return t;
		}(t);
		for (const a of Rn(o, Cn, "comment")) {
			const e = Bn(a, "id");
			if (null === e) continue;
			const t = Bn(a, "author") ?? "", o = Bn(a, "initials") ?? void 0, s = Fs(Bn(a, "date")), l = Fs(a.getAttributeNS("http://schemas.microsoft.com/office/word/2023/wordml/word16du", "dateUtc")), c = Rn(a, Cn, "p"), u = n ? await n(a) : void 0, d = u && u.length > 0 ? u : void 0, p = d ? Ds(d) : c.map((e) => Os(e)).join("\n").trim(), f = c.length > 0 ? Bn(c[0], "paraId") ?? void 0 : void 0, h = void 0 !== f ? i.get(f) : void 0;
			r.set(e, {
				author: t,
				...o ? { initials: o } : {},
				...void 0 !== s ? { date: s } : {},
				...void 0 !== l ? { dateUtc: l } : {},
				text: p,
				...d ? { blocks: d } : {},
				...h?.resolved ? { resolved: !0 } : {},
				...f ? { paraId: f } : {},
				...h?.parentParaId ? { parentParaId: h.parentParaId } : {}
			});
		}
		return r;
	}
	const Us = {
		people: {
			path: "word/people.xml",
			relationshipType: "http://schemas.microsoft.com/office/2011/relationships/people",
			contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.people+xml",
			relationshipId: "rIdPeople",
			namespace: "http://schemas.microsoft.com/office/word/2012/wordml",
			localName: "people"
		},
		commentsIds: {
			path: "word/commentsIds.xml",
			relationshipType: "http://schemas.microsoft.com/office/2016/09/relationships/commentsIds",
			contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.commentsIds+xml",
			relationshipId: "rIdCommentsIds",
			namespace: "http://schemas.microsoft.com/office/word/2016/wordml/cid",
			localName: "commentsIds"
		},
		commentsExtensible: {
			path: "word/commentsExtensible.xml",
			relationshipType: "http://schemas.microsoft.com/office/2018/08/relationships/commentsExtensible",
			contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtensible+xml",
			relationshipId: "rIdCommentsExtensible",
			namespace: "http://schemas.microsoft.com/office/word/2018/wordml/cex",
			localName: "commentsExtensible"
		}
	};
	async function zs(e, t = {}) {
		t.onProgress?.("opening-docx");
		const n = await w.default.loadAsync(e), r = await R(n), o = await X(n), i = await n.file("word/document.xml")?.async("string");
		if (!i) throw new Error("Missing word/document.xml");
		const a = await n.file("word/_rels/document.xml.rels")?.async("string"), s = or(a), l = await async function(e, t) {
			if (!e) return;
			const n = new b.DOMParser().parseFromString(e, "application/xml"), r = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map();
			for (const a of Array.from(n.documentElement?.childNodes ?? [])) {
				if (a.nodeType !== a.ELEMENT_NODE) continue;
				const e = a;
				if ("Relationship" !== e.localName) continue;
				const t = e.getAttribute("Type"), n = Object.keys(Us).find((e) => Us[e].relationshipType === t);
				if (!n) continue;
				if (o.set(n, (o.get(n) ?? 0) + 1), "External" === e.getAttribute("TargetMode")) continue;
				const i = e.getAttribute("Target"), s = i ? k("word/document.xml", i) : null;
				s && !r.has(n) && r.set(n, s);
			}
			const i = {};
			for (const [a, s] of Object.entries(Us)) {
				if (1 !== o.get(a)) continue;
				const e = await t(r.get(a) ?? s.path);
				if (!e || e.length > 1e6) continue;
				const n = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
				n?.namespaceURI === s.namespace && n.localName === s.localName && (i[a] = e);
			}
			return Object.keys(i).length > 0 ? i : void 0;
		}(a, async (e) => await n.file(e)?.async("string") ?? null), c = await n.file("word/styles.xml")?.async("string") ?? null, u = Gr(await n.file("word/numbering.xml")?.async("string") ?? null, c), d = await n.file("word/settings.xml")?.async("string") ?? null, p = function(e) {
			const t = { adjustLineHeightInTable: !0 };
			if (!e) return t;
			const n = new b.DOMParser().parseFromString(e, "application/xml"), r = Ln(n.documentElement, Cn, "documentProtection");
			if (r) {
				const e = Bn(r, "enforcement");
				t.documentProtection = {
					edit: Bn(r, "edit") ?? void 0,
					enforcement: "1" === e || "true" === e || "on" === e,
					sourceXml: new b.XMLSerializer().serializeToString(r)
				};
			}
			const o = pr(Bn(Ln(n.documentElement, Cn, "defaultTabStop"), "val"));
			void 0 !== o && Number.isFinite(o) && o > 0 && (t.defaultTabStop = o);
			const i = Ln(n.documentElement, Cn, "autoHyphenation");
			if (i) {
				const e = Bn(i, "val");
				t.autoHyphenation = "0" !== e && "false" !== e;
			}
			const a = Ln(n.documentElement, Cn, "mirrorMargins");
			if (a) {
				const e = Bn(a, "val");
				t.mirrorMargins = "0" !== e && "false" !== e;
			}
			const s = Ln(n.documentElement, Cn, "doNotHyphenateCaps");
			if (s) {
				const e = Bn(s, "val");
				t.doNotHyphenateCaps = "0" !== e && "false" !== e;
			}
			const l = Number.parseInt(Bn(Ln(n.documentElement, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "consecutiveHyphenLimit"), "val") ?? "", 10);
			Number.isFinite(l) && l >= 0 && (t.consecutiveHyphenLimit = l);
			const c = pr(Bn(Ln(n.documentElement, Cn, "hyphenationZone"), "val"));
			void 0 !== c && (t.hyphenationZone = c), t.footnoteSettings = kr(Ln(n.documentElement, Cn, "footnotePr")), t.endnoteSettings = kr(Ln(n.documentElement, Cn, "endnotePr"));
			const u = Ln(n.documentElement, Cn, "compat");
			if (u) {
				const e = Ln(u, Cn, "adjustLineHeightInTable");
				if (e) {
					const n = Bn(e, "val");
					t.adjustLineHeightInTable = "0" !== n && "false" !== n;
				}
				const n = Ln(u, Cn, "allowSpaceOfSameStyleInTable");
				if (n) {
					const e = Bn(n, "val");
					t.allowSpaceOfSameStyleInTable = "0" !== e && "false" !== e;
				}
				const r = u.getElementsByTagNameNS(Cn, "compatSetting");
				for (let o = 0; o < r.length; o += 1) {
					const e = r.item(o);
					if ("compatibilityMode" !== Bn(e, "name")) continue;
					const n = Number.parseInt(Bn(e, "val") ?? "", 10);
					Number.isFinite(n) && n > 0 && (t.compatibilityMode = n);
				}
			}
			return t;
		}(d), f = function(e) {
			if (!(!e || e.length > 1048576 || /<!DOCTYPE|<!ENTITY/i.test(e))) try {
				const t = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
				if (!t || "http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== t.namespaceURI || "settings" !== t.localName) return;
				const n = Ur(t, Cn, "docVars");
				if (1 !== n.length) return;
				const r = Ur(n[0], Cn, "docVar");
				if (r.length > 256) return;
				const o = /* @__PURE__ */ new Map();
				for (const e of r) {
					const t = e.getAttributeNS(Cn, "name"), n = e.getAttributeNS(Cn, "val");
					if (null === t || null === n || !Fr(t) || !Br(n)) continue;
					const r = t.toLowerCase();
					"__proto__" !== r && "constructor" !== r && "prototype" !== r && (o.has(r) ? o.set(r, null) : o.set(r, {
						name: t,
						value: n
					}));
				}
				const i = Object.create(null);
				for (const e of o.values()) e && (i[e.name] = e.value);
				return Object.keys(i).length ? i : void 0;
			} catch {
				return;
			}
		}(d), h = function(e) {
			if (!e) return;
			const t = new b.DOMParser().parseFromString(e, "application/xml").getElementsByTagNameNS(Cn, "fonts")[0];
			if (!t) return;
			const n = [];
			for (const r of Rn(t, Cn, "font")) {
				const e = Bn(r, "name");
				if (!e) continue;
				const t = { name: e }, o = Bn(Ln(r, Cn, "altName"), "val");
				o && (t.altName = o);
				const i = Bn(Ln(r, Cn, "family"), "val");
				i && (t.family = i);
				const a = Bn(Ln(r, Cn, "pitch"), "val");
				a && (t.pitch = a);
				const s = Bn(Ln(r, Cn, "charset"), "val");
				s && (t.charset = s);
				const l = Bn(Ln(r, Cn, "panose1"), "val");
				l && (t.panose1 = l);
				const c = Ln(r, Cn, "sig");
				if (c) {
					const e = {};
					for (let t = 0; t < c.attributes.length; t += 1) {
						const n = c.attributes[t];
						e[n.localName ?? n.name] = n.value;
					}
					Object.keys(e).length > 0 && (t.sig = e);
				}
				n.push(t);
			}
			return n.length > 0 ? n : void 0;
		}(await n.file("word/fontTable.xml")?.async("string") ?? null), m = await n.file("word/theme/theme1.xml")?.async("string") ?? null, g = null !== m, v = vr(m), y = function(e, t, n) {
			if (!e) return;
			const r = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
			if (!r) return;
			const o = Ln(r, Cn, "docDefaults"), i = Ln(Ln(o, Cn, "pPrDefault"), Cn, "pPr"), a = Ln(Ln(o, Cn, "rPrDefault"), Cn, "rPr"), s = i ? {
				spacingBefore: 0,
				spacingAfter: 0,
				...Ao(_o(i, t.colors))
			} : Ao(_o(i, t.colors)), l = fo(a, t), c = {};
			let u;
			for (const d of Rn(r, Cn, "style")) {
				const e = Bn(d, "styleId"), r = Bn(d, "type");
				if (!e || "paragraph" !== r && "character" !== r && "table" !== r) continue;
				const o = Bn(Ln(d, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "name"), "val") ?? e, i = Bn(d, "customStyle"), a = null == i ? void 0 : jn(i), p = no({
					id: e,
					name: o,
					type: r,
					customStyle: a
				}), f = Bn(Ln(d, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "basedOn"), "val") ?? void 0, h = Bn(Ln(d, "http://schemas.openxmlformats.org/wordprocessingml/2006/main", "next"), "val") ?? void 0, m = Hn(d, "qFormat"), g = Hn(d, "semiHidden"), w = Hn(d, "unhideWhenUsed"), b = Bn(Ln(d, Cn, "uiPriority"), "val"), v = null === b ? NaN : Number(b), y = Number.isInteger(v) && v >= 0 ? v : void 0, x = Ao(_o(Ln(d, Cn, "pPr"), t.colors));
				if (n && "paragraph" === r && !x.list) {
					const e = Kr(Ln(d, Cn, "pPr"), n, {
						trackInstance: !1,
						implicitStyleNumbering: !1
					});
					e && (x.list = e.list);
				}
				if (n && "paragraph" === r && !x.list) {
					const t = Qr(e, n);
					t && (x.list = t.list);
				}
				const k = fo(Ln(d, Cn, "rPr"), t);
				let S;
				if ("table" === r) {
					const n = Ln(d, Cn, "tblPr"), r = (e) => {
						const t = Bn(Ln(n, Cn, e), "val"), r = t ? Number(t) : NaN;
						return Number.isFinite(r) && r > 0 ? Math.floor(r) : void 0;
					}, o = r("tblStyleRowBandSize"), i = r("tblStyleColBandSize"), a = {};
					for (const e of Rn(d, Cn, "tblStylePr")) {
						const n = Bn(e, "type");
						if (!n) continue;
						const r = Ln(e, Cn, "tcPr"), o = To(r, void 0, t.colors), i = ko(Ln(e, Cn, "tblPr")), s = lo(Ln(r, Cn, "shd"), t.colors), l = fo(Ln(e, Cn, "rPr"), t), c = ao(oo(Ln(r, Cn, "tcBorders"))), u = _o(Ln(e, Cn, "pPr"), t.colors), d = So(Ln(e, Cn, "trPr"));
						(s || l || c || u || d || o || i) && (a[n] = {
							...s ? { shading: s } : {},
							...l ? { textStyle: l } : {},
							...c ? { borders: c } : {},
							...u ? { paragraphStyle: u } : {},
							...d ? { rowStyle: d } : {},
							...o ? { cellStyle: o } : {},
							...i ? { tableStyle: i } : {}
						});
					}
					S = {
						...ko(n, e) ?? { styleId: e },
						...void 0 !== o ? { rowBandSize: o } : {},
						...void 0 !== i ? { colBandSize: i } : {},
						...Object.keys(a).length > 0 ? { conditionalFormats: a } : {}
					};
				}
				const N = "paragraph" === r && jn(Bn(d, "default"));
				N && (u = e), c[e] = {
					id: e,
					name: o,
					type: r,
					...p ? { builtinStyle: p } : {},
					...void 0 !== a ? { customStyle: a } : {},
					isDefault: jn(Bn(d, "default")),
					basedOn: f,
					nextStyle: h,
					qFormat: m,
					uiPriority: y,
					semiHidden: g,
					unhideWhenUsed: w,
					paragraphStyle: "paragraph" === r && N ? so(s, x) : x,
					textStyle: "paragraph" === r && N ? so(l, k) : k,
					tableStyle: S
				};
			}
			for (const d of Object.values(c)) {
				let e = d.basedOn;
				const t = /* @__PURE__ */ new Set([d.id]);
				for (; e && !t.has(e);) {
					t.add(e);
					const n = c[e];
					if (!n) break;
					!d.paragraphStyle?.list && n.paragraphStyle?.list && ((d.paragraphStyle ??= {}).list = { ...n.paragraphStyle.list }), e = n.basedOn;
				}
			}
			return u && c[u] ? c : ((s || l) && (c.Normal = {
				id: "Normal",
				name: "Normal",
				type: "paragraph",
				builtinStyle: "normal",
				paragraphStyle: s,
				textStyle: l
			}), ao(c));
		}(c, v, u);
		t.onProgress?.("parsing-document");
		const x = new b.DOMParser().parseFromString(i, "application/xml"), S = x.documentElement ? Ln(x.documentElement, Cn, "background") : null, N = S?.getAttribute("w:color") ?? S?.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", "color") ?? null, E = x.getElementsByTagNameNS(Cn, "body")[0];
		if (!E) return {
			...mn([K([{ text: "" }])]),
			...r ? { coreTimestamps: r } : {},
			...f ? { documentVariables: f } : {},
			...o ? { documentProperties: o } : {},
			...l ? { commentMetadataParts: l } : {}
		};
		const I = {
			assets: {},
			byPath: /* @__PURE__ */ new Map(),
			nextId: 1
		}, T = or(await n.file("word/_rels/numbering.xml.rels")?.async("string") ?? null);
		for (const [w, b] of u.parsedPictureBullets) {
			const e = b.relationshipId ? T.get(b.relationshipId) : void 0;
			if (!e) continue;
			const t = await Zn(n, I, e);
			t && u.pictureBullets.set(w, rr(b, t));
		}
		let C = null;
		const $ = [], A = [[]];
		let _ = !1, P = null;
		const M = (e) => {
			_ && (e.style = {
				...e.style ?? {},
				pageBreakBefore: !0
			}, _ = !1), P && "paragraph" === e.type && (e.dropCap = P, P = null), A[A.length - 1].push(e);
		};
		let D = 0;
		for (let w = 0; w < E.childNodes.length; w += 1) {
			const e = E.childNodes[w];
			if (e?.nodeType === e.ELEMENT_NODE) {
				const t = e;
				"http://schemas.openxmlformats.org/wordprocessingml/2006/main" === t.namespaceURI && "sectPr" !== t.localName && (D += 1);
			}
		}
		let L = 0;
		const O = () => {
			L += 1, D > 0 && t.onProgress?.("parsing-document", L / D);
		}, F = bs(u, n, s, I, v);
		for (let w = 0; w < E.childNodes.length; w += 1) {
			const e = E.childNodes[w];
			if (e?.nodeType !== e.ELEMENT_NODE) continue;
			const t = e;
			if ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" === t.namespaceURI) {
				if ("sectPr" === t.localName) $.push(Do(t)), A.push([]), _ = !1;
				else if ("p" === t.localName) {
					const e = await cs(t, u, n, s, I, v, F);
					for (const t of e.paragraphs) M(t);
					e.dropCapFrame && (P = e.dropCapFrame), e.pageBreakAfter && (_ = !0);
					const r = Ln(t, Cn, "pPr"), o = r ? Ln(r, Cn, "sectPr") : null;
					o && ($.push(Do(o)), A.push([]), _ = !1), O();
				} else if ("tbl" === t.localName) M(await ms(t, 0, 0, 0, 0, v, F)), O();
				else if ("sdt" === t.localName) {
					for (const e of await ws(t, u, n, s, I, v, F)) M(e);
					O();
				} else if ("customXml" === t.localName) {
					const e = da(t);
					for (let r = 0; r < t.childNodes.length; r += 1) {
						const o = t.childNodes[r];
						if (o?.nodeType === o.ELEMENT_NODE) for (const t of await gs(o, u, n, s, I, v, F)) t.customXmlWrappers = [e, ...t.customXmlWrappers ?? []], M(t);
					}
					O();
				}
				await Wn(50, L);
			}
		}
		if (0 === $.length) {
			const e = Ln(E, Cn, "sectPr");
			$.push(e ? Do(e) : {
				pageSettings: Lo(E),
				headerRIds: {},
				footerRIds: {}
			});
		}
		t.onProgress?.("parsing-headers-footers");
		const B = [], U = (e) => Object.keys(e.headerRIds).length > 0 || Object.keys(e.footerRIds).length > 0, z = $.filter(U).length;
		let j = 0;
		const H = () => {
			j += 1, z > 0 && t.onProgress?.("parsing-headers-footers", j / z);
		};
		for (let w = 0; w < $.length; w += 1) {
			const e = $[w], t = A[w] ?? [];
			Oo(t, e.docGridLinePitchPx, e.docGridMode, e.docGridType, p);
			const r = async (t) => {
				if (!t) return [];
				const r = s.get(t);
				if (!r) return [];
				let o = r.startsWith("/") ? r.slice(1) : r;
				o.startsWith("word/") || (o = `word/${r}`);
				const i = await n.file(o)?.async("string"), a = await ir(n, o);
				if (!C && i) {
					const e = i.match(/<v:textpath[^>]*string="([^"]+)"/i), t = i.match(/<v:shape\b([^>]*)>/i)?.[1] ?? "", r = (e) => t.match(new RegExp(`${e}="([^"]+)"`, "i"))?.[1], o = (e) => e.replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
					if (e?.[1]) C = {
						kind: "text",
						text: o(e[1]),
						color: r("fillcolor"),
						opacity: Number(r("fillopacity")) || void 0,
						rotation: Number(r("rotation")) || void 0
					};
					else {
						const e = i.match(/<v:imagedata[^>]*(?:r:id|id)="([^"]+)"/i)?.[1], t = e ? a.get(e) : void 0;
						if (t) {
							const e = t.startsWith("../") ? `word/${t.slice(3)}` : t, o = await Zn(n, I, e);
							o && (C = {
								kind: "image",
								src: o,
								color: r("fillcolor"),
								opacity: Number(r("fillopacity")) || void 0,
								rotation: Number(r("rotation")) || void 0
							});
						}
					}
				}
				const l = await vs(i ?? null, u, n, a, I, v);
				return Oo(l, e.docGridLinePitchPx, e.docGridMode, e.docGridType, p), l;
			}, o = await r(e.headerRIds.default), i = await r(e.headerRIds.first), a = await r(e.headerRIds.even), l = await r(e.footerRIds.default), c = await r(e.footerRIds.first), d = await r(e.footerRIds.even);
			U(e) && H(), await Wn(2, j);
			const f = ye(e.pageSettings ?? {
				width: 816,
				height: 1056,
				orientation: "portrait",
				margins: {
					top: 96,
					right: 96,
					bottom: 96,
					left: 96,
					header: 48,
					footer: 48,
					gutter: 0
				}
			}), h = w > 0 ? $[w]?.breakType : void 0, m = e.pageNumbering, g = e.lineNumbering, b = e.endnotePosition, y = e.docGridMode && e.docGridLinePitchPx ? {
				pitch: e.docGridLinePitchPx,
				type: e.docGridType
			} : void 0, x = e.verticalAlignment, k = e.bidi, S = e.propertyRevision ? {
				...e.propertyRevision,
				previous: {
					...e.propertyRevision.previous,
					pageSettings: ye(e.propertyRevision.previous.pageSettings)
				}
			} : void 0;
			B.push({
				id: `section:${w + 1}`,
				blocks: t.length > 0 ? t : [K([{ text: "" }])],
				pageSettings: f,
				...e.pageBorder ? { pageBorder: e.pageBorder } : {},
				header: o.length > 0 ? o : void 0,
				firstPageHeader: i.length > 0 ? i : void 0,
				evenPageHeader: a.length > 0 ? a : void 0,
				footer: l.length > 0 ? l : void 0,
				firstPageFooter: c.length > 0 ? c : void 0,
				evenPageFooter: d.length > 0 ? d : void 0,
				...h ? { breakType: h } : {},
				...m ? { pageNumbering: m } : {},
				...g ? { lineNumbering: g } : {},
				...b ? { endnotePosition: b } : {},
				...y ? { lineGrid: y } : {},
				...x ? { verticalAlignment: x } : {},
				...k ? { bidi: k } : {},
				...S ? { propertyRevision: S } : {}
			});
		}
		const q = await n.file("word/footnotes.xml")?.async("string") ?? null, V = await async function(e, t, n, r, o, i) {
			const a = await xs("footnote", e, t, n, r, o, i);
			return {
				byDocxId: a.byDocxId,
				footnotes: a.notes,
				separator: a.separator,
				continuationSeparator: a.continuationSeparator
			};
		}(q, u, n, q ? await ir(n, "word/footnotes.xml") : /* @__PURE__ */ new Map(), I, v);
		p.footnoteSettings && (V.footnotes.settings = p.footnoteSettings);
		const G = Object.keys(V.footnotes.items).length > 0 || V.footnotes.separator || V.footnotes.continuationSeparator || V.footnotes.settings ? V.footnotes : void 0;
		(function(e, t) {
			const n = (e) => {
				if ("paragraph" !== e.type) for (const t of e.rows) for (const e of t.cells) for (const t of e.blocks) n(t);
				else e.runs.forEach((n, r) => {
					const o = n, i = o.__importedFootnoteRef;
					if (!i) return;
					delete o.__importedFootnoteRef;
					const a = t.get(i.docxId);
					a && (e.runs[r] = {
						id: n.id,
						text: n.text,
						styles: n.styles,
						revision: n.revision,
						kind: "footnoteReference",
						footnoteReference: {
							footnoteId: a.id,
							...i.customMark ? { customMark: i.customMark } : {}
						}
					});
				});
			};
			js(e, n);
		})(B, V.byDocxId);
		const Z = await n.file("word/endnotes.xml")?.async("string") ?? null, Q = await async function(e, t, n, r, o, i) {
			const a = await xs("endnote", e, t, n, r, o, i);
			return {
				byDocxId: a.byDocxId,
				endnotes: a.notes,
				separator: a.separator,
				continuationSeparator: a.continuationSeparator
			};
		}(Z, u, n, Z ? await ir(n, "word/endnotes.xml") : /* @__PURE__ */ new Map(), I, v);
		p.endnoteSettings && (Q.endnotes.settings = p.endnoteSettings);
		const ee = Object.keys(Q.endnotes.items).length > 0 || Q.endnotes.separator || Q.endnotes.continuationSeparator || Q.endnotes.settings ? Q.endnotes : void 0;
		(function(e, t) {
			const n = (e) => {
				if ("paragraph" !== e.type) for (const t of e.rows) for (const e of t.cells) for (const t of e.blocks) n(t);
				else e.runs.forEach((n, r) => {
					const o = n, i = o.__importedEndnoteRef;
					if (!i) return;
					delete o.__importedEndnoteRef;
					const a = t.get(i.docxId);
					a && (e.runs[r] = {
						id: n.id,
						text: n.text,
						styles: n.styles,
						revision: n.revision,
						kind: "endnoteReference",
						endnoteReference: {
							endnoteId: a.id,
							...i.customMark ? { customMark: i.customMark } : {}
						}
					});
				});
			};
			js(e, n);
		})(B, Q.byDocxId);
		const te = _s(B), se = function(e, t) {
			const n = /* @__PURE__ */ new Set([...e.keys(), ...t.keys()]);
			if (0 === n.size) return;
			const r = [...n].sort((e, t) => {
				const n = Number.parseInt(e, 10), r = Number.parseInt(t, 10);
				return Number.isNaN(n) || Number.isNaN(r) ? e.localeCompare(t) : n - r;
			}), o = /* @__PURE__ */ new Map();
			for (const l of r) o.set(l, Y());
			const i = /* @__PURE__ */ new Map();
			for (const [l, c] of t) {
				const e = o.get(l);
				e && c.paraId && i.set(c.paraId, e);
			}
			const a = {}, s = [];
			for (const l of r) {
				const n = e.get(l), r = t.get(l);
				if (!n && !r) continue;
				const c = o.get(l), u = r?.parentParaId ? i.get(r.parentParaId) : void 0, d = Number.parseInt(l, 10);
				a[c] = {
					id: c,
					author: r?.author ?? "",
					...r?.initials ? { initials: r.initials } : {},
					...void 0 !== r?.date ? { date: r.date } : {},
					...void 0 !== r?.dateUtc ? { dateUtc: r.dateUtc } : {},
					...r?.resolved ? { resolved: r.resolved } : {},
					...u ? { parentId: u } : {},
					text: r?.text ?? "",
					...r?.blocks ? { blocks: r.blocks } : {},
					...n?.start ? { start: n.start } : {},
					...n?.end ? { end: n.end } : {},
					...Number.isNaN(d) ? {} : { docxIdHint: d }
				}, s.push(c);
			}
			return s.length > 0 ? {
				items: a,
				order: s
			} : void 0;
		}(Rs(B), await Bs(await n.file("word/comments.xml")?.async("string") ?? null, await n.file("word/commentsExtended.xml")?.async("string") ?? null, bs(u, n, await ir(n, "word/comments.xml"), I, v))), le = B.length > 1 || B.some((e) => (e.header?.length ?? 0) > 0 || (e.firstPageHeader?.length ?? 0) > 0 || (e.evenPageHeader?.length ?? 0) > 0 || (e.footer?.length ?? 0) > 0 || (e.firstPageFooter?.length ?? 0) > 0 || (e.evenPageFooter?.length ?? 0) > 0 || void 0 !== e.breakType || void 0 !== e.pageNumbering || void 0 !== e.lineNumbering || void 0 !== e.endnotePosition || void 0 !== e.lineGrid || void 0 !== e.verticalAlignment || void 0 !== e.bidi || void 0 !== e.pageBorder), ce = Object.keys(I.assets).length > 0, ue = (e) => {
			if (g) {
				const t = v.data?.name?.toLowerCase() ?? "", n = [
					"oasis",
					"office",
					"facet",
					"integral",
					"ion",
					"retrospect"
				].find((e) => t.includes(e));
				e.design = {
					...e.design ?? {},
					...n ? { themeId: n } : {},
					...v.data ? { themeData: v.data } : {}
				};
			}
			N && (e.design = {
				...e.design ?? {},
				pageColor: `#${N.replace(/^#/, "")}`
			}), C && (e.design = {
				...e.design ?? {},
				watermark: C
			});
			const t = {};
			p.documentProtection && (t.documentProtection = p.documentProtection), void 0 !== p.defaultTabStop && (t.defaultTabStop = p.defaultTabStop), p.allowSpaceOfSameStyleInTable && (t.allowSpaceOfSameStyleInTable = !0), p.autoHyphenation && (t.autoHyphenation = !0), p.doNotHyphenateCaps && (t.doNotHyphenateCaps = !0), p.mirrorMargins && (t.mirrorMargins = !0), void 0 !== p.compatibilityMode && (t.compatibilityMode = p.compatibilityMode), void 0 !== p.consecutiveHyphenLimit && (t.consecutiveHyphenLimit = p.consecutiveHyphenLimit), void 0 !== p.hyphenationZone && (t.hyphenationZone = p.hyphenationZone), Object.keys(t).length > 0 && (e.settings = {
				...e.settings ?? {},
				...t
			}), h && (e.fontTable = h), r && (e.coreTimestamps = r), o && (e.documentProperties = o), f && (e.documentVariables = f);
			let n = e;
			return G && (n.footnotes = G, n = function(e) {
				const t = e.footnotes;
				if (!t || 0 === Object.keys(t.items).length) return e;
				const { sections: n, sectionsChanged: r, nextItems: o, itemsChanged: i } = Ns(e, t, Ts);
				return r || i ? {
					...e,
					sections: r ? n : e.sections,
					footnotes: {
						...t,
						items: i ? o : t.items
					}
				} : e;
			}(n)), ee && (n.endnotes = ee, n = function(e) {
				const t = e.endnotes;
				if (!t || 0 === Object.keys(t.items).length) return e;
				const { sections: n, sectionsChanged: r, nextItems: o, itemsChanged: i } = Ns(e, t, Cs);
				return r || i ? {
					...e,
					sections: r ? n : e.sections,
					endnotes: {
						...t,
						items: i ? o : t.items
					}
				} : e;
			}(n)), te && (n.bookmarks = te), se && (n.comments = se), l && (n.commentMetadataParts = l), n;
		};
		if (le) {
			const e = mn([]);
			return e.sections = B, 1 === B.length && (e.pageSettings = B[0].pageSettings), y && (e.styles = y), ce && (e.assets = I.assets), ue(e);
		}
		const de = B[0], pe = mn(de?.blocks.length > 0 ? de.blocks : [K([{ text: "" }])], de?.pageSettings);
		return ce && (pe.assets = I.assets), y && (pe.styles = y), ue(pe);
	}
	function js(e, t) {
		for (const n of e) n.blocks.forEach(t), n.header?.forEach(t), n.firstPageHeader?.forEach(t), n.evenPageHeader?.forEach(t), n.footer?.forEach(t), n.firstPageFooter?.forEach(t), n.evenPageFooter?.forEach(t);
	}
	const Hs = [
		"blocks",
		"header",
		"firstPageHeader",
		"evenPageHeader",
		"footer",
		"firstPageFooter",
		"evenPageFooter"
	];
	function qs(e, t) {
		const n = e.map(t);
		return n.some((t, n) => t !== e[n]) ? n : e;
	}
	function Ws(e, t) {
		const n = /* @__PURE__ */ new WeakMap(), r = (e) => {
			const o = n.get(e);
			if (o) return o;
			const i = qs(e, (e) => {
				const n = t.block?.(e) ?? e;
				if ("paragraph" === n.type) {
					const e = qs(n.runs, (e) => {
						if ("textBox" !== e.kind) return e;
						const t = r(e.textBox.blocks);
						return t === e.textBox.blocks ? e : {
							...e,
							textBox: {
								...e.textBox,
								blocks: t
							}
						};
					});
					return e === n.runs ? n : {
						...n,
						runs: e
					};
				}
				const o = qs(n.rows, (e) => {
					t.row?.(e);
					const n = qs(e.cells, (e) => {
						t.cell?.(e);
						const n = r(e.blocks);
						return n === e.blocks ? e : {
							...e,
							blocks: n
						};
					});
					return n === e.cells ? e : {
						...e,
						cells: n
					};
				});
				return o === n.rows ? n : {
					...n,
					rows: o
				};
			});
			return n.set(e, i), i;
		}, o = e.sections && qs(e.sections, (e) => {
			let t = e;
			for (const n of Hs) {
				const o = e[n];
				if (!o) continue;
				const i = r(o);
				i !== o && (t = {
					...t,
					[n]: i
				});
			}
			return t;
		}), i = (e) => {
			if (!e) return e;
			let t = e.items;
			for (const [n, o] of Object.entries(e.items)) {
				const i = r(o.blocks);
				i !== o.blocks && (t === e.items && (t = { ...t }), t[n] = {
					...o,
					blocks: i
				});
			}
			return t === e.items ? e : {
				...e,
				items: t
			};
		}, a = i(e.footnotes), s = i(e.endnotes);
		return o === e.sections && a === e.footnotes && s === e.endnotes ? e : {
			...e,
			sections: o,
			footnotes: a,
			endnotes: s
		};
	}
	const Xs = [
		"am/pm",
		"AM/PM",
		"dddd",
		"MMMM",
		"yyyy",
		"ddd",
		"MMM",
		"dd",
		"MM",
		"yy",
		"HH",
		"hh",
		"mm",
		"ss",
		"d",
		"M",
		"H",
		"h",
		"m",
		"s"
	];
	function Vs(e) {
		if (!e.length || e.length > 256) return;
		const t = [];
		for (let n = 0; n < e.length;) {
			const r = e[n];
			if ("'" === r) {
				const r = e.indexOf("'", n + 1);
				if (r < 0) return;
				t.push({ literal: e.slice(n + 1, r) }), n = r + 1;
				continue;
			}
			const o = Xs.find((t) => e.startsWith(t, n));
			if (o) {
				if (n += o.length, n < e.length && e[n] === o[0] && "am/pm" !== o && "AM/PM" !== o) return;
				t.push({ token: o });
			} else {
				if (/\p{L}/u.test(r) || "\\" === r || M(r)) return;
				t.push({ literal: r }), n++;
			}
		}
		return t.some((e) => "token" in e) ? t : void 0;
	}
	function Gs(e) {
		return !!Vs(e);
	}
	function Zs(e, t, n = {}) {
		const r = Vs(t);
		if (!r || !Number.isFinite(e)) return;
		const o = new Date(e);
		if (Number.isFinite(o.getTime())) try {
			const e = {
				timeZone: n.timeZone ?? "UTC",
				calendar: "gregory",
				numberingSystem: "latn"
			}, t = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
				...e,
				year: "numeric",
				month: "2-digit",
				day: "2-digit",
				hour: "2-digit",
				minute: "2-digit",
				second: "2-digit",
				hourCycle: "h23"
			}).formatToParts(o).map((e) => [e.type, e.value])), i = n.locale ?? "en-US", a = (t) => new Intl.DateTimeFormat(i, {
				...e,
				month: t
			}).format(o), s = (t) => new Intl.DateTimeFormat(i, {
				...e,
				weekday: t
			}).format(o), l = Number(t.hour), c = l % 12 || 12, u = (e) => String(e).padStart(2, "0"), d = {
				d: String(Number(t.day)),
				dd: t.day,
				ddd: s("short"),
				dddd: s("long"),
				M: String(Number(t.month)),
				MM: t.month,
				MMM: a("short"),
				MMMM: a("long"),
				yy: t.year.slice(-2),
				yyyy: t.year.padStart(4, "0"),
				H: String(l),
				HH: u(l),
				h: String(c),
				hh: u(c),
				m: String(Number(t.minute)),
				mm: t.minute,
				s: String(Number(t.second)),
				ss: t.second,
				"am/pm": l < 12 ? "am" : "pm",
				"AM/PM": l < 12 ? "AM" : "PM"
			};
			return r.map((e) => "literal" in e ? e.literal : d[e.token]).join("");
		} catch {
			return;
		}
	}
	function Ys(e, t) {
		const n = e.subtype;
		if ("date" !== n?.kind || ![
			"date",
			"dateTime",
			"text"
		].includes(n.storeMappedDataAs ?? "text") || n.calendar && !["gregorian", "gregorianUs"].includes(n.calendar) || n.lid && !["en-US", "pt-BR"].includes(n.lid)) return null;
		const r = "pt-BR" === n.lid ? "pt-BR" : "en-US", o = n.dateFormat ?? ("pt-BR" === r ? "dd/MM/yyyy" : "M/d/yyyy");
		let i = t, a = !1;
		if ("text" === (n.storeMappedDataAs ?? "text") && !/^\d{4}-\d{2}-\d{2}/.test(t)) {
			const e = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
			if (!e || ![
				"M/d/yyyy",
				"MM/dd/yyyy",
				"d/M/yyyy",
				"dd/MM/yyyy"
			].includes(o)) return null;
			const n = o.startsWith("d"), r = n ? e[2] : e[1], s = n ? e[1] : e[2];
			i = `${e[3]}-${r.padStart(2, "0")}-${s.padStart(2, "0")}`, a = !0;
		}
		const s = /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(i);
		if (!s) return null;
		const l = Number(s[1]), c = Number(s[2]), u = Number(s[3]), d = /* @__PURE__ */ new Date(`${s[1]}-${s[2]}-${s[3]}T00:00:00Z`);
		if (!Number.isFinite(d.getTime()) || d.getUTCFullYear() !== l || d.getUTCMonth() + 1 !== c || d.getUTCDate() !== u) return null;
		const p = 10 === i.length ? `${i}T00:00:00Z` : i, f = Date.parse(p);
		if (!Number.isFinite(f)) return null;
		const h = Zs(f, o, {
			locale: r,
			timeZone: "UTC"
		});
		return void 0 === h || a && h !== t ? null : {
			display: h,
			fullDate: p
		};
	}
	function Js(e, t) {
		const n = e.subtype;
		switch (n?.kind) {
			case "text": return t;
			case "checkbox": return n.checked ? "1" : "0";
			case "date": {
				if (!n.fullDate) return null;
				const r = Ys(e, n.fullDate);
				return r && r.display === t ? "date" === n.storeMappedDataAs ? n.fullDate.slice(0, 10) : "dateTime" === n.storeMappedDataAs ? n.fullDate : t : null;
			}
			case "comboBox":
			case "dropDownList": {
				const e = (n.listItems ?? []).filter((e) => (e.displayText ?? e.value ?? "") === t);
				return 1 === e.filter((e) => (e.value ?? e.displayText ?? "") === n.lastSelectedValue).length ? n.lastSelectedValue : 1 === e.length ? e[0].value ?? e[0].displayText ?? "" : 0 === e.length && "comboBox" === n.kind ? t : null;
			}
			default: return null;
		}
	}
	function Qs(e, t) {
		const n = e.subtype;
		if (/[\r\t]/.test(t) || t.includes("\n") && ("text" !== n?.kind || !n.multiline)) return null;
		switch (n?.kind) {
			case "text": return {
				display: t,
				properties: e
			};
			case "checkbox": {
				if (![
					"0",
					"1",
					"false",
					"true"
				].includes(t)) return null;
				const r = "1" === t || "true" === t, o = r ? n.checkedStateChar : n.uncheckedStateChar;
				if (void 0 !== o && !/^[0-9a-f]{1,6}$/i.test(o)) return null;
				const i = void 0 === o ? r ? 9746 : 9744 : Number.parseInt(o, 16);
				return i > 1114111 || i >= 55296 && i <= 57343 ? null : {
					display: String.fromCodePoint(i),
					properties: {
						...e,
						...e.showingPlcHdr ? { showingPlcHdr: !1 } : {},
						subtype: {
							...n,
							checked: r
						}
					}
				};
			}
			case "date": {
				const r = Ys(e, t);
				return r ? {
					display: r.display,
					properties: {
						...e,
						...e.showingPlcHdr ? { showingPlcHdr: !1 } : {},
						subtype: {
							...n,
							fullDate: r.fullDate
						}
					}
				} : null;
			}
			case "comboBox":
			case "dropDownList": {
				const r = (n.listItems ?? []).filter((e) => (e.value ?? e.displayText ?? "") === t);
				return r.length > 1 || !r.length && "dropDownList" === n.kind ? null : {
					display: r[0]?.displayText ?? r[0]?.value ?? t,
					properties: {
						...e,
						...e.showingPlcHdr ? { showingPlcHdr: !1 } : {},
						subtype: {
							...n,
							lastSelectedValue: t
						}
					}
				};
			}
			default: return null;
		}
	}
	function Ks(e, t) {
		if (!e || !t?.storeItemID || !t.xpath) return null;
		try {
			const n = cl(e, t.storeItemID), r = t.xpath.trim();
			if (!n || !r.startsWith("/")) return null;
			const o = il(r);
			if (!o || o.length < 2) return null;
			const i = o.pop();
			if (i.includes("[")) return null;
			const a = ol(i);
			if (!a) return null;
			const s = rl(t.prefixMappings);
			if (a.prefix && !s.has(a.prefix)) return null;
			const l = ul(n.xml, `/${o.join("/")}`, s);
			return !l || l.attribute ? null : ll(l.element).filter((e) => sl(e, a.prefix, a.localName, s)).length;
		} catch {
			return null;
		}
	}
	function el(e) {
		return e.trim().replace(/[{}]/g, "").toLowerCase();
	}
	function tl(e) {
		if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(e)) throw new Error("Unsupported custom XML declaration");
		return new b.DOMParser({ onError: () => {
			throw new Error("Malformed custom XML");
		} }).parseFromString(e, "application/xml");
	}
	function nl(e) {
		const t = tl(e).documentElement;
		return t && (t.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/customXml", "itemID") ?? t.getAttribute("ds:itemID") ?? t.getAttribute("itemID"))?.trim() || null;
	}
	function rl(e) {
		const t = /* @__PURE__ */ new Map();
		if (!e) return t;
		const n = /xmlns:([A-Za-z_][\w.-]*)\s*=\s*(["'])(.*?)\2/g;
		let r = 0;
		for (const o of e.matchAll(n)) {
			if (e.slice(r, o.index).trim() || t.has(o[1])) throw new Error("Malformed prefix mappings");
			t.set(o[1], o[3]), r = o.index + o[0].length;
		}
		if (e.slice(r).trim()) throw new Error("Malformed prefix mappings");
		return t;
	}
	function ol(e) {
		const t = /^(?:([\p{L}_][\p{L}\p{N}_.-]*):)?([\p{L}_][\p{L}\p{N}_.-]*)(?:\[(?:(\d+)|@(?:([\p{L}_][\p{L}\p{N}_.-]*):)?([\p{L}_][\p{L}\p{N}_.-]*)\s*=\s*(['"])(.*?)\6)\])?$/u.exec(e);
		if (!t) return null;
		const n = t[3] ? Number.parseInt(t[3], 10) : 1;
		return !Number.isFinite(n) || n < 1 ? null : {
			...t[1] ? { prefix: t[1] } : {},
			localName: t[2],
			index: n,
			...t[5] ? { predicate: {
				prefix: t[4],
				localName: t[5],
				value: t[7]
			} } : {}
		};
	}
	function il(e) {
		const t = [];
		let n = "", r = 1;
		for (let o = 1; o < e.length; o += 1) {
			const i = e[o];
			if (n) i === n && (n = "");
			else if ("'" === i || "\"" === i) n = i;
			else if ("/" === i) {
				if (o === r) return null;
				t.push(e.slice(r, o)), r = o + 1;
			}
		}
		return n || r === e.length ? null : (t.push(e.slice(r)), t);
	}
	function al(e, t, n) {
		if (!t) return !0;
		const r = t.prefix && n.get(t.prefix);
		if (t.prefix && !r) return !1;
		if (r ? !e.hasAttributeNS(r, t.localName) : !e.hasAttribute(t.localName)) return !1;
		const o = r ? e.getAttributeNS(r, t.localName) : e.getAttribute(t.localName);
		return null !== o && o === t.value;
	}
	function sl(e, t, n, r) {
		if (e.localName !== n) return !1;
		if (!t) return !e.namespaceURI;
		const o = r.get(t);
		return void 0 !== o && e.namespaceURI === o;
	}
	function ll(e) {
		const t = [];
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			r?.nodeType === r.ELEMENT_NODE && t.push(r);
		}
		return t;
	}
	function cl(e, t) {
		const n = el(t);
		let r = null;
		for (const o of Object.values(e.parts)) {
			if ("xml" !== o.kind || !/^customXml\/item\d+\.xml$/i.test(o.path)) continue;
			const t = (o.relationships?.find((e) => "External" !== e.targetMode && e.type.endsWith("/customXmlProps") && e.resolvedTarget))?.resolvedTarget;
			if (!t) continue;
			const i = e.parts[t];
			if (!i || "xml" !== i.kind) continue;
			let a;
			try {
				a = nl(i.data);
			} catch {
				continue;
			}
			if (a && el(a) === n) {
				if (r) return null;
				r = {
					storeItemId: a,
					itemPartPath: o.path,
					itemPropsPartPath: t,
					xml: o.data
				};
			}
		}
		return r;
	}
	function ul(e, t, n) {
		const r = tl(e), o = r.documentElement;
		if (!o) return null;
		const i = t.trim(), a = i.replace(/\/text\(\)$/, "");
		if (!a.startsWith("/") || a.endsWith("/")) return null;
		const s = il(a);
		if (!s?.length) return null;
		const l = s.at(-1)?.startsWith("@") ? s.pop() : null;
		if (l && a !== i) return null;
		const c = ol(s[0]);
		if (!c || 1 !== c.index) return null;
		if (!sl(o, c.prefix, c.localName, n) || !al(o, c.predicate, n)) return null;
		let u = o;
		for (let g = 1; g < s.length; g += 1) {
			const e = ol(s[g]);
			if (!e) return null;
			const t = ll(u).filter((t) => sl(t, e.prefix, e.localName, n) && al(t, e.predicate, n))[e.index - 1];
			if (!t) return null;
			u = t;
		}
		if (!l) return {
			document: r,
			element: u
		};
		const d = l.slice(1);
		if (!ol(d) || d.includes("[")) return null;
		const p = d.indexOf(":");
		if (p < 0) return {
			document: r,
			element: u,
			attribute: {
				localName: d,
				qualifiedName: d
			}
		};
		const f = d.slice(0, p), h = d.slice(p + 1), m = n.get(f);
		return m ? {
			document: r,
			element: u,
			attribute: {
				namespaceUri: m,
				localName: h,
				qualifiedName: `${f}:${h}`
			}
		} : null;
	}
	function dl(e, t) {
		const n = [];
		let r = t.element;
		for (; r.parentNode?.nodeType === r.ELEMENT_NODE;) {
			const e = r.parentNode;
			n.push(ll(e).indexOf(r)), r = e;
		}
		return JSON.stringify([
			e,
			n.reverse(),
			t.attribute && [t.attribute.namespaceUri, t.attribute.localName]
		]);
	}
	function pl(e, t) {
		if (!e || !t?.storeItemID || !t.xpath) return null;
		let n, r;
		try {
			if (n = cl(e, t.storeItemID), !n) return null;
			r = ul(n.xml, t.xpath, rl(t.prefixMappings));
		} catch {
			return null;
		}
		if (!r || !r.attribute && ll(r.element).length) return null;
		const o = function(e) {
			return e.attribute ? e.attribute.namespaceUri ? e.element.getAttributeNS(e.attribute.namespaceUri, e.attribute.localName) : e.element.getAttribute(e.attribute.localName) : e.element.textContent ?? "";
		}(r);
		return null === o ? null : {
			storeItemId: n.storeItemId,
			itemPartPath: n.itemPartPath,
			itemPropsPartPath: n.itemPropsPartPath,
			value: o,
			kind: r.attribute ? "attribute" : "element",
			targetKey: dl(n.itemPartPath, r)
		};
	}
	function fl(e, t, n, r) {
		if (!t.sdtPr.dataBinding) return;
		const o = e.get(t.groupId);
		o ? o.value += `${r}${n}` : e.set(t.groupId, {
			wrapper: t,
			value: n
		});
	}
	function hl(e) {
		return e.blocks.map(gl).filter(Boolean).join("\n");
	}
	function ml(e) {
		return e.cells.map(hl).filter(Boolean).join("	");
	}
	function gl(e) {
		return "paragraph" === e.type ? ke(e) : e.rows.map(ml).filter(Boolean).join("\n");
	}
	function wl(e) {
		const t = /* @__PURE__ */ new Map();
		return Ws(e, {
			block: (e) => {
				for (const n of e.sdtWrappers ?? []) fl(t, n, gl(e), "\n");
				return "paragraph" === e.type && function(e, t) {
					for (const n of e.runs) for (const e of n.sdtWrappers ?? []) fl(t, e, n.text, "");
				}(e, t), e;
			},
			row: (e) => {
				for (const n of e.sdtWrappers ?? []) fl(t, n, ml(e), "\n");
			},
			cell: (e) => {
				for (const n of e.sdtWrappers ?? []) fl(t, n, hl(e), "\n");
			}
		}), t;
	}
	const bl = /* @__PURE__ */ new WeakMap();
	function vl(e) {
		const t = bl.get(e);
		if (t) return t;
		const n = /* @__PURE__ */ new Map(), r = (e, t) => {
			const r = n.get(e.groupId);
			r ? r.pieces.push(t) : n.set(e.groupId, {
				wrapper: e,
				pieces: [t]
			});
		}, o = (e) => 1 === e.length && "paragraph" === e[0]?.type ? e[0] : void 0, i = (e, t, n) => {
			for (const o of e.sdtWrappers ?? []) r(o, {
				owner: `${t}:${e.id}`,
				value: e,
				span: n && {
					paragraph: n,
					start: 0,
					end: n.runs.length,
					inline: !1
				}
			});
		};
		return Ws(e, {
			block: (e) => {
				if (i(e, e.type, "paragraph" === e.type ? e : void 0), "paragraph" !== e.type) return e;
				const t = /* @__PURE__ */ new Map();
				for (const [n, o] of e.runs.entries()) for (const i of o.sdtWrappers ?? []) {
					const a = t.get(i.groupId);
					if (a?.span?.end === n) {
						a.span.end += 1, a.value.push(o);
						continue;
					}
					const s = {
						owner: `inline:${e.id}`,
						value: [o],
						span: {
							paragraph: e,
							start: n,
							end: n + 1,
							inline: !0
						}
					};
					t.set(i.groupId, s), r(i, s);
				}
				return e;
			},
			row: (e) => {
				i(e, "row", 1 === e.cells.length ? o(e.cells[0].blocks) : void 0);
			},
			cell: (e) => i(e, "cell", o(e.blocks))
		}), bl.set(e, n), n;
	}
	function yl(e) {
		if (!e || 1 !== e.pieces.length) return;
		const { wrapper: t } = e;
		if (![
			"text",
			"checkbox",
			"comboBox",
			"dropDownList",
			"date"
		].includes(t.sdtPr.subtype?.kind ?? "") || t.sdtPr.showingPlcHdr && "text" === t.sdtPr.subtype?.kind) return;
		const n = e.pieces[0].span;
		if (!n) return;
		if ("text" !== t.sdtPr.subtype?.kind && !e.pieces[0].owner.startsWith("paragraph:") && !e.pieces[0].owner.startsWith("inline:")) return;
		const r = n.paragraph.runs.slice(n.start, n.end);
		return r.length && r.every((e) => "text" === e.kind && !e.revision && !e.revisionRangeMarker && (n.inline ? 1 === e.sdtWrappers?.length : !e.sdtWrappers?.length)) ? n : void 0;
	}
	function xl(e) {
		return e.paragraph.runs.slice(e.start, e.end).map((e) => e.text).join("");
	}
	function kl(e) {
		const { showingPlcHdr: t, subtype: n, ...r } = e.sdtPr, o = "checkbox" === n?.kind ? {
			...n,
			checked: void 0
		} : "date" === n?.kind ? {
			...n,
			fullDate: void 0
		} : "comboBox" === n?.kind || "dropDownList" === n?.kind ? {
			...n,
			lastSelectedValue: void 0
		} : n;
		return {
			...e,
			sdtPr: {
				...r,
				subtype: o
			}
		};
	}
	function Sl(e) {
		return JSON.stringify(e.pieces.map(({ value: e }) => e), (e, t) => {
			if ("id" !== e || "string" != typeof t || !t.startsWith("run:")) return t;
		});
	}
	function Nl(e, t) {
		for (const [n, r] of e) {
			const e = r.wrapper.sdtPr.lock;
			if (!e || "unlocked" === e) continue;
			const o = t.get(n), i = (t) => JSON.stringify("sdtLocked" === e ? kl(t) : t);
			if (!o || i(r.wrapper) !== i(o.wrapper)) return r;
			if (r.pieces.length !== o.pieces.length || r.pieces.some((e, t) => e.owner !== o.pieces[t].owner)) return r;
			if ("sdtLocked" !== e && Sl(r) !== Sl(o)) return r;
		}
	}
	function El(e) {
		const t = [], n = /* @__PURE__ */ new Map(), r = [];
		let o = 0;
		for (const i of e) {
			const e = ke(i);
			t.push({
				id: i.id,
				base: o,
				length: e.length
			}), n.has(i.id) || n.set(i.id, o), r.push(e), o += e.length + 1;
		}
		return {
			text: r.join("\n"),
			spans: t,
			baseById: n
		};
	}
	function Il(e, t, n) {
		return e < t ? t : e > n ? n : e;
	}
	function Tl(e, t, n) {
		const r = El(t);
		let o = !1;
		for (const h of e.order) {
			const t = e.items[h];
			if (t && (t.start && r.baseById.has(t.start.paragraphId) || t.end && r.baseById.has(t.end.paragraphId))) {
				o = !0;
				break;
			}
		}
		if (!o) return e;
		const i = El(n);
		if (r.text === i.text) return e;
		const a = r.text.length, s = i.text.length, l = Math.min(a, s), c = function(e, t, n) {
			let r = 0;
			for (; r < n && e.charCodeAt(e.length - 1 - r) === t.charCodeAt(t.length - 1 - r);) r += 1;
			return r;
		}(r.text, i.text, l), u = function(e, t, n) {
			let r = 0;
			for (; r < n && e.charCodeAt(r) === t.charCodeAt(r);) r += 1;
			return r;
		}(r.text, i.text, l - c), d = (e) => {
			const t = r.baseById.get(e.paragraphId);
			if (void 0 === t) return e;
			const n = function(e, t) {
				for (const r of t) if (e <= r.base + r.length) return {
					paragraphId: r.id,
					offset: Math.max(0, e - r.base)
				};
				const n = t[t.length - 1];
				return {
					paragraphId: n.id,
					offset: n.length
				};
			}(Il(function(e, t, n, r, o) {
				return e <= r ? e : e >= t - o ? e + (n - t) : r;
			}(t + Il(e.offset, 0, a - t), a, s, u, c), 0, s), i.spans);
			return n.paragraphId === e.paragraphId && n.offset === e.offset ? e : {
				...e,
				paragraphId: n.paragraphId,
				offset: n.offset
			};
		};
		let p = !1;
		const f = { ...e.items };
		for (const h of e.order) {
			const t = e.items[h];
			if (!t) continue;
			let n = t;
			if (t.start && r.baseById.has(t.start.paragraphId)) {
				const e = d(t.start);
				e !== t.start && (n = {
					...n,
					start: e
				});
			}
			if (t.end && r.baseById.has(t.end.paragraphId)) {
				const e = d(t.end);
				e !== t.end && (n = {
					...n,
					end: e
				});
			}
			n !== t && (f[h] = n, p = !0);
		}
		return p ? {
			...e,
			items: f
		} : e;
	}
	function Cl(e, t, n) {
		return Tl(e, t, n);
	}
	function $l(e, t, n) {
		return Tl(e, t, n);
	}
	function Al(e, t) {
		const n = /* @__PURE__ */ new Map();
		for (const l of t) {
			const e = n.get(l.span.paragraph.id);
			e ? e.push(l) : n.set(l.span.paragraph.id, [l]);
		}
		let { bookmarks: r, comments: o } = e.document, { anchor: i, focus: a } = e.selection;
		const s = Ws(e.document, { block: (e) => {
			if ("paragraph" !== e.type) return e;
			const t = n.get(e.id);
			if (!t) return e;
			let s = e;
			for (const { span: n, value: l, control: c, properties: u } of t.sort((e, t) => t.span.start - e.span.start)) {
				const e = s, t = e.runs.slice(0, n.start).reduce((e, t) => e + t.text.length, 0), d = e.runs.slice(n.start, n.end).reduce((e, t) => e + t.text.length, 0), p = e.runs.slice(n.start, n.end);
				let f = 0;
				const h = (e) => u && e ? e.map((e) => e.groupId === c.wrapper.groupId ? {
					...e,
					sdtPr: u
				} : e) : e, m = p.map((e, t) => {
					const n = l.slice(f, t === p.length - 1 ? void 0 : f + e.text.length);
					return f += n.length, e.text !== n || u ? {
						...e,
						text: n,
						sdtWrappers: h(e.sdtWrappers)
					} : e;
				}), g = [
					...e.runs.slice(0, n.start),
					...m,
					...e.runs.slice(n.end)
				];
				s = {
					...e,
					runs: g,
					sdtWrappers: h(e.sdtWrappers)
				};
				const w = (n) => {
					if (n.paragraphId !== e.id) return n;
					const r = Ee(e, n), o = r <= t ? r : r >= t + d ? r + l.length - d : t + Math.min(r - t, l.length);
					return Ne(s, o);
				};
				i = w(i), a = w(a), r && (r = Cl(r, [e], [s])), o && (o = $l(o, [e], [s]));
			}
			return s;
		} });
		return {
			...e,
			document: {
				...s,
				bookmarks: r,
				comments: o
			},
			selection: {
				...e.selection,
				anchor: i,
				focus: a
			}
		};
	}
	function _l(e, t, n) {
		return {
			level: "warning",
			code: e,
			message: `Content control ${t.wrapper.sdtPr.alias ?? t.wrapper.sdtPr.tag ?? t.wrapper.sdtPr.id ?? t.wrapper.groupId}: ${n}`
		};
	}
	function Pl(e) {
		if ("end" === e.kind) return `<w:bookmarkEnd w:id="${e.wId}"/>`;
		const t = (void 0 !== e.colFirst ? ` w:colFirst="${e.colFirst}"` : "") + (void 0 !== e.colLast ? ` w:colLast="${e.colLast}"` : "");
		return `<w:bookmarkStart w:id="${e.wId}" w:name="${Pr(e.name ?? "")}"${t}/>`;
	}
	function Rl(e) {
		switch (e.kind) {
			case "start": return `<w:commentRangeStart w:id="${e.wId}"/>`;
			case "end": return `<w:commentRangeEnd w:id="${e.wId}"/>`;
			case "reference": return `<w:r><w:commentReference w:id="${e.wId}"/></w:r>`;
		}
	}
	const Ml = [
		"pStyle",
		"keepNext",
		"keepLines",
		"pageBreakBefore",
		"framePr",
		"widowControl",
		"numPr",
		"suppressLineNumbers",
		"pBdr",
		"shd",
		"tabs",
		"suppressAutoHyphens",
		"kinsoku",
		"wordWrap",
		"overflowPunct",
		"topLinePunct",
		"autoSpaceDE",
		"autoSpaceDN",
		"bidi",
		"adjustRightInd",
		"snapToGrid",
		"spacing",
		"ind",
		"contextualSpacing",
		"mirrorIndents",
		"suppressOverlap",
		"jc",
		"textDirection",
		"textAlignment",
		"textboxTightWrap",
		"outlineLvl",
		"divId",
		"cnfStyle",
		"rPr",
		"sectPr",
		"pPrChange"
	], Dl = [
		"rStyle",
		"rFonts",
		"b",
		"bCs",
		"i",
		"iCs",
		"caps",
		"smallCaps",
		"strike",
		"dstrike",
		"outline",
		"shadow",
		"emboss",
		"imprint",
		"noProof",
		"snapToGrid",
		"vanish",
		"webHidden",
		"color",
		"spacing",
		"w",
		"kern",
		"position",
		"sz",
		"szCs",
		"highlight",
		"u",
		"effect",
		"bdr",
		"shd",
		"fitText",
		"vertAlign",
		"rtl",
		"cs",
		"em",
		"lang",
		"eastAsianLayout",
		"specVanish",
		"oMath",
		"rPrChange"
	], Ll = [
		"tblStyle",
		"tblpPr",
		"tblOverlap",
		"bidiVisual",
		"tblStyleRowBandSize",
		"tblStyleColBandSize",
		"tblW",
		"jc",
		"tblCellSpacing",
		"tblInd",
		"tblBorders",
		"shd",
		"tblLayout",
		"tblCellMar",
		"tblLook",
		"tblCaption",
		"tblDescription",
		"tblPrChange"
	], Ol = [
		"name",
		"aliases",
		"basedOn",
		"next",
		"link",
		"autoRedefine",
		"hidden",
		"uiPriority",
		"semiHidden",
		"unhideWhenUsed",
		"qFormat",
		"locked",
		"personal",
		"personalCompose",
		"personalReply",
		"rsid",
		"pPr",
		"rPr",
		"tblPr",
		"trPr",
		"tcPr",
		"tblStylePr"
	];
	function Fl(e, t) {
		const n = e.includes(":") ? e.split(":")[1] : e, r = t.indexOf(n);
		return r >= 0 ? r : 9999;
	}
	const Bl = [
		"cnfStyle",
		"tcW",
		"gridSpan",
		"hMerge",
		"vMerge",
		"tcBorders",
		"shd",
		"noWrap",
		"tcMar",
		"textDirection",
		"tcFitText",
		"vAlign",
		"hideMark",
		"headers",
		"cellIns",
		"cellDel",
		"cellMerge",
		"tcPrChange"
	];
	function Ul(e, t) {
		return e.map((e, n) => {
			const r = /^<w:([\w]+)(?=[\s/>])/.exec(e)?.[1], o = e.startsWith("<mc:AlternateContent") ? /<mc:Fallback>\s*<w:([\w]+)(?=[\s/>])/.exec(e)?.[1] : void 0, i = t.findIndex((e) => e.endsWith("PrChange"));
			return {
				xml: e,
				index: n,
				rank: r || o ? Fl(r ?? o, t) : i < 0 ? 9999 : i - .5
			};
		}).sort((e, t) => e.rank - t.rank || e.index - t.index).map((e) => e.xml).join("");
	}
	function zl(e, t = "000000") {
		return "none" === e.type || e.width <= 0 ? "w:val=\"nil\"/>" : `w:val="${"dotted" === e.type ? "dotted" : "dashed" === e.type ? "dashed" : "single"}" w:sz="${Math.max(1, Math.round(8 * e.width))}" w:space="0" w:color="${Lr(e.color, t)}"/>`;
	}
	function jl(e) {
		const t = [
			["top", e.borderTop],
			["left", e.borderLeft],
			["bottom", e.borderBottom],
			["right", e.borderRight],
			["between", e.borderBetween],
			["bar", e.borderBar]
		].filter((e) => null != e[1]).map(([e, t]) => `<w:${e} ${zl(t)}`);
		return t.length > 0 ? `<w:pBdr>${t.join("")}</w:pBdr>` : "";
	}
	const Hl = "6F6F6F";
	function ql(e) {
		return e ? Object.entries(e).map(([e, t]) => ` ${e}="${Pr(t)}"`).join("") : "";
	}
	function Wl(e) {
		const t = /^\d+$/.test(e.id) ? e.id : String(Array.from(e.id).reduce((e, t) => 31 * e + t.charCodeAt(0) >>> 0, 0)), n = Number.isFinite(e.date) ? new Date(e.date).toISOString() : (/* @__PURE__ */ new Date(0)).toISOString();
		return `w:id="${t}" w:author="${Pr(e.author)}" w:date="${n}"`;
	}
	function Xl(e) {
		if (!e || 0 === Object.keys(e).length) return "";
		const t = ho.filter(([, t]) => void 0 !== e[t]).map(([t, n]) => `w:${t}="${e[n] ? "1" : "0"}"`).join(" ");
		return t ? `<w:cnfStyle ${t}/>` : "";
	}
	function Vl(e, t) {
		return void 0 === t ? "" : t ? `<w:${e}/>` : `<w:${e} w:val="0"/>`;
	}
	function Gl(e, t, n = {}) {
		if ("number" == typeof t && Number.isFinite(t)) return `<w:${e} w:w="${Dr(t) ?? 0}" w:type="dxa"/>`;
		if ("string" == typeof t) {
			const n = t.trim();
			if ("auto" === n) return `<w:${e} w:w="0" w:type="auto"/>`;
			if (n.endsWith("%")) {
				const t = Number.parseFloat(n.slice(0, -1));
				if (Number.isFinite(t)) return `<w:${e} w:w="${Math.round(50 * t)}" w:type="pct"/>`;
			}
			const r = Number.parseFloat(n);
			if (Number.isFinite(r)) return `<w:${e} w:w="${Math.round(r)}" w:type="dxa"/>`;
		}
		return n.fallbackAuto ? `<w:${e} w:w="0" w:type="auto"/>` : "";
	}
	function Zl(e, t = !0) {
		return Gl("tblW", e, { fallbackAuto: t });
	}
	function Yl(e) {
		return zl(e ?? {
			width: .75,
			type: "solid",
			color: `#${Hl}`
		}, Hl);
	}
	function Jl(e) {
		if (!e) return "";
		const t = [], n = (e, n) => {
			void 0 !== n && Number.isFinite(n) && t.push(`<w:${e} w:w="${Dr(n) ?? 0}" w:type="dxa"/>`);
		};
		return n("top", e.top), n("left", e.left), n("bottom", e.bottom), n("right", e.right), n("start", e.start), n("end", e.end), t.length > 0 ? `<w:tblCellMar>${t.join("")}</w:tblCellMar>` : "";
	}
	function Ql(e, t) {
		const n = Math.max(1, Math.floor(e.colSpan ?? 1)), r = [], o = Xl(e.conditionalStyle);
		o && r.push(o);
		const i = function(e) {
			return Gl("tcW", e);
		}(e.style?.width ?? t);
		i && r.push(i), n > 1 && r.push(`<w:gridSpan w:val="${n}"/>`), "restart" === e.vMerge ? r.push("<w:vMerge w:val=\"restart\"/>") : "continue" === e.vMerge && r.push("<w:vMerge/>"), e.style?.shading && r.push(Or(e.style.shading));
		const a = Vl("noWrap", e.style?.noWrap);
		a && r.push(a);
		const s = Vl("tcFitText", e.style?.fitText);
		if (s && r.push(s), e.style?.headers && r.push(`<w:headers w:val="${Pr(e.style.headers)}"/>`), e.style?.verticalAlign) {
			const t = "middle" === e.style.verticalAlign ? "center" : e.style.verticalAlign;
			r.push(`<w:vAlign w:val="${t}"/>`);
		}
		e.style?.textDirection && r.push(`<w:textDirection w:val="${e.style.textDirection}"/>`), r.push(function(e) {
			const t = e.style, n = t?.padding, r = Dr(n ?? t?.paddingTop ?? 0), o = Dr(n ?? t?.paddingBottom ?? 0);
			return `<w:tcMar><w:top w:w="${r ?? 0}" w:type="dxa"/><w:left w:w="${Dr(n ?? t?.paddingLeft ?? 5.4) ?? 0}" w:type="dxa"/><w:bottom w:w="${o ?? 0}" w:type="dxa"/><w:right w:w="${Dr(n ?? t?.paddingRight ?? 5.4) ?? 0}" w:type="dxa"/>${void 0 !== t?.paddingStart ? `<w:start w:w="${Dr(t.paddingStart) ?? 0}" w:type="dxa"/>` : ""}${void 0 !== t?.paddingEnd ? `<w:end w:w="${Dr(t.paddingEnd) ?? 0}" w:type="dxa"/>` : ""}</w:tcMar>`;
		}(e)), r.push(function(e) {
			const t = [
				`<w:top ${Yl(e.style?.borderTop)}`,
				`<w:left ${Yl(e.style?.borderLeft)}`,
				`<w:bottom ${Yl(e.style?.borderBottom)}`,
				`<w:right ${Yl(e.style?.borderRight)}`
			];
			return e.style?.borderStart && t.push(`<w:start ${Yl(e.style.borderStart)}`), e.style?.borderEnd && t.push(`<w:end ${Yl(e.style.borderEnd)}`), e.style?.borderTopLeftToBottomRight && t.push(`<w:tl2br ${Yl(e.style.borderTopLeftToBottomRight)}`), e.style?.borderTopRightToBottomLeft && t.push(`<w:tr2bl ${Yl(e.style.borderTopRightToBottomLeft)}`), `<w:tcBorders>${t.join("")}</w:tcBorders>`;
		}(e));
		const l = Vl("hideMark", e.style?.hideMark);
		if (l && r.push(l), e.style?.propertyRevision) {
			const t = e.style.propertyRevision, n = Ql({
				...e,
				style: t.previous
			});
			r.push(`<w:tcPrChange ${Wl(t)}>${n}</w:tcPrChange>`);
		}
		if (e.style?.revision) {
			const t = e.style.revision, n = "insert" === t.type ? "cellIns" : "delete" === t.type ? "cellDel" : "cellMerge", o = "merge" === t.type ? `${t.previous?.vMerge ? ` w:vMergeOrig="${"restart" === t.previous.vMerge ? "rest" : "cont"}"` : ""}${e.vMerge ? ` w:vMerge="${"restart" === e.vMerge ? "rest" : "cont"}"` : ""}` : "";
			r.push(`<w:${n} ${Wl(t)}${o}/>`);
		}
		return r.length > 0 ? `<w:tcPr>${Ul(r, Bl)}</w:tcPr>` : "";
	}
	function Kl(e, t) {
		if (void 0 === t || !Number.isFinite(t)) return "";
		const n = Math.floor(t);
		return n > 0 ? `<w:${e} w:val="${n}"/>` : "";
	}
	function ec(e, t) {
		const n = "number" == typeof e ? Dr(e) : "string" == typeof e ? Number.parseFloat(e) : null, r = null !== n && Number.isFinite(n);
		if (!r && !t) return "";
		const o = [];
		return r && o.push(`w:val="${Math.round(n)}"`), o.push(`w:hRule="${t ?? "atLeast"}"`), `<w:trHeight ${o.join(" ")}/>`;
	}
	function tc(e) {
		if (!e) return "";
		const t = [], n = Kl("gridBefore", e.gridBefore);
		n && t.push(n);
		const r = Kl("gridAfter", e.gridAfter);
		r && t.push(r);
		const o = Gl("wBefore", e.widthBefore);
		o && t.push(o);
		const i = Gl("wAfter", e.widthAfter);
		i && t.push(i);
		const a = Gl("tblCellSpacing", e.cellSpacing);
		a && t.push(a);
		const s = ec(e.height, e.heightRule);
		s && t.push(s);
		const l = Vl("cantSplit", e.cantSplit);
		l && t.push(l);
		const c = Vl("hidden", e.hidden);
		c && t.push(c);
		const u = Vl("tblHeader", e.isHeader);
		return u && t.push(u), e.align && t.push(`<w:jc w:val="${e.align}"/>`), t.length > 0 ? `<w:trPr>${t.join("")}</w:trPr>` : "";
	}
	function nc(e) {
		const t = [], n = Xl(e.conditionalStyle);
		n && t.push(n);
		const r = Kl("gridBefore", e.style?.gridBefore);
		r && t.push(r);
		const o = Kl("gridAfter", e.style?.gridAfter);
		o && t.push(o);
		const i = Gl("wBefore", e.style?.widthBefore);
		i && t.push(i);
		const a = Gl("wAfter", e.style?.widthAfter);
		a && t.push(a);
		const s = Gl("tblCellSpacing", e.style?.cellSpacing);
		s && t.push(s);
		const l = function(e) {
			return ec(e.style?.height, e.style?.heightRule);
		}(e);
		l && t.push(l);
		const c = Vl("cantSplit", e.style?.cantSplit);
		c && t.push(c), (e.style?.isHeader ?? e.isHeader) && t.push("<w:tblHeader/>");
		const u = Vl("hidden", e.style?.hidden);
		if (u && t.push(u), e.style?.align && t.push(`<w:jc w:val="${e.style.align}"/>`), e.style?.propertyRevision) {
			const n = e.style.propertyRevision;
			t.push(`<w:trPrChange ${Wl(n)}>${tc(n.previous)}</w:trPrChange>`);
		}
		if (e.style?.revision && "merge" !== e.style.revision.type) {
			const n = e.style.revision, r = "insert" === n.type ? "ins" : "del";
			t.push(`<w:${r} ${Wl(n)}/>`);
		}
		return t.length > 0 ? `<w:trPr>${t.join("")}</w:trPr>` : "";
	}
	function rc(e) {
		const t = e?.borders;
		if (!t) return "";
		const n = mo.map(([e, n]) => [e, t[n]]).filter((e) => !!e[1]).map(([e, t]) => `<w:${e} ${zl(t)}`).join("");
		return n ? `<w:tblBorders>${n}</w:tblBorders>` : "";
	}
	function oc(e) {
		const t = [];
		if (e.style?.styleId && t.push(`<w:tblStyle w:val="${Pr(e.style.styleId)}"/>`), e.style?.tblLook) {
			const n = e.style.tblLook;
			t.push(`<w:tblLook w:firstRow="${n.firstRow ? "1" : "0"}" w:lastRow="${n.lastRow ? "1" : "0"}" w:firstColumn="${n.firstCol ? "1" : "0"}" w:lastColumn="${n.lastCol ? "1" : "0"}" w:noHBand="${n.noHBand ? "1" : "0"}" w:noVBand="${n.noVBand ? "1" : "0"}"/>`);
		}
		e.style?.altTitle && t.push(`<w:tblCaption w:val="${Pr(e.style.altTitle)}"/>`), e.style?.altDescription && t.push(`<w:tblDescription w:val="${Pr(e.style.altDescription)}"/>`);
		const n = function(e) {
			if (!e || 0 === Object.keys(e).length) return "";
			const t = (e) => {
				const t = Dr(e);
				return null === t ? void 0 : String(t);
			}, n = {
				horzAnchor: e.horizontalAnchor,
				vertAnchor: e.verticalAnchor,
				tblpX: t(e.x),
				tblpY: t(e.y),
				tblpXSpec: e.xAlign,
				tblpYSpec: e.yAlign,
				topFromText: t(e.distanceTop),
				rightFromText: t(e.distanceRight),
				bottomFromText: t(e.distanceBottom),
				leftFromText: t(e.distanceLeft)
			};
			return `<w:tblpPr ${Object.entries(n).filter((e) => void 0 !== e[1]).map(([e, t]) => `w:${e}="${Pr(t)}"`).join(" ")}/>`;
		}(e.style?.floating);
		n && t.push(n);
		const r = e.gridCols && e.gridCols.length > 0 ? e.gridCols.reduce((e, t) => e + t, 0) : void 0;
		t.push(Zl(e.style?.width ?? r)), e.style?.align && t.push(`<w:jc w:val="${e.style.align}"/>`);
		const o = Gl("tblCellSpacing", e.style?.cellSpacing);
		o && t.push(o);
		const i = Jl(e.style?.defaultCellMargins);
		i && t.push(i);
		const a = rc(e.style);
		a && t.push(a);
		const s = Gl("tblInd", e.style?.indentLeft);
		s && t.push(s), t.push(`<w:tblLayout w:type="${e.style?.layout ?? "fixed"}"/>`);
		const l = Vl("bidiVisual", e.style?.bidiVisual);
		if (l && t.push(l), e.style?.tblOverlap && t.push(`<w:tblOverlap w:val="${Pr(e.style.tblOverlap)}"/>`), e.style?.revision) {
			const n = e.style.revision, r = oc({
				...e,
				style: n.previous
			});
			t.push(`<w:tblPrChange ${Wl(n)}>${r}</w:tblPrChange>`);
		}
		return `<w:tblPr>${Ul(t, Ll)}</w:tblPr>`;
	}
	function ic(e, t, n) {
		if (!e && !t && !n) return "";
		const r = [];
		void 0 !== e?.width && r.push(Zl(e.width)), e?.align && r.push(`<w:jc w:val="${e.align}"/>`);
		const o = Gl("tblCellSpacing", e?.cellSpacing);
		o && r.push(o);
		const i = Gl("tblInd", e?.indentLeft);
		i && r.push(i);
		const a = e ? rc(e) : "";
		a && r.push(a), e?.layout && r.push(`<w:tblLayout w:type="${e.layout}"/>`);
		const s = Jl(e?.defaultCellMargins);
		if (s && r.push(s), n) r.push(n);
		else if (t) {
			const e = ic(t.previous) || "<w:tblPrEx/>";
			r.push(`<w:tblPrExChange ${Wl(t)}>${e}</w:tblPrExChange>`);
		}
		return r.length > 0 ? `<w:tblPrEx>${r.join("")}</w:tblPrEx>` : "";
	}
	function ac(e, t) {
		const n = function(e) {
			const t = [], n = [];
			for (let r = 0; r < e.rows.length; r += 1) {
				const o = e.rows[r];
				if (o.style?.hidden) continue;
				let i = Math.max(0, Math.floor(o.style?.gridBefore ?? 0));
				for (let e = 0; e < o.cells.length; e += 1) {
					for (; t[i] > 0;) i += 1;
					const a = o.cells[e];
					if ("continue" === a.vMerge) continue;
					const s = Math.max(1, a.colSpan ?? 1), l = Math.max(1, a.rowSpan ?? 1);
					n.push({
						rowIndex: r,
						cellIndex: e,
						visualRowIndex: r,
						visualColumnIndex: i,
						rowSpan: l,
						colSpan: s,
						cell: a
					});
					for (let e = 0; e < s; e += 1) t[i + e] = Math.max(t[i + e] ?? 0, l);
					i += s;
				}
				for (let e = 0; e < t.length; e += 1) t[e] > 0 && (t[e] -= 1);
			}
			if (e.style?.bidiVisual && n.length > 0) {
				const e = Math.max(...n.map((e) => e.visualColumnIndex + e.colSpan));
				for (const t of n) t.visualColumnIndex = e - t.visualColumnIndex - t.colSpan;
			}
			return n;
		}(e), r = new Map(n.map((e) => [`${e.rowIndex}:${e.cellIndex}`, e])), o = e.rows.map((n, o) => {
			const i = n.cells.map((n, i) => {
				const a = r.get(`${o}:${i}`), s = a && e.gridCols ? e.gridCols.slice(a.visualColumnIndex, a.visualColumnIndex + Math.max(1, a.colSpan)).reduce((e, t) => e + t, 0) : void 0, l = (n.blocks.length > 0 ? n.blocks : [{
					id: "",
					type: "paragraph",
					runs: [{
						id: "",
						text: "",
						kind: "text"
					}]
				}]).map((e) => t(e, n)).join(""), c = "continue" === n.vMerge ? "<w:p/>" : l;
				return `<w:tc${ql(n.extAttributes)}>${Ql(n, s)}${c}</w:tc>`;
			}).join("");
			return `<w:tr${ql(n.extAttributes)}>${ic(n.propertyExceptions, n.propertyExceptionsRevision, n.tblPrExChangeXml)}${nc(n)}${i}</w:tr>`;
		}).join(""), i = e.gridCols ? `<w:tblGrid>${e.gridCols.map((e) => `<w:gridCol w:w="${Dr(e) ?? 0}"/>`).join("")}${e.gridRevision ? `<w:tblGridChange ${Wl(e.gridRevision)}><w:tblGrid>${e.gridRevision.previous.map((e) => `<w:gridCol w:w="${Dr(e) ?? 0}"/>`).join("")}</w:tblGrid></w:tblGridChange>` : ""}</w:tblGrid>` : "";
		return `<w:tbl>${oc(e)}${i}${o}</w:tbl>`;
	}
	const sc = "http://schemas.microsoft.com/office/word/2012/wordml", lc = {
		dataBinding: [
			"prefixMappings",
			"xpath",
			"storeItemID"
		],
		text: ["multiLine"],
		date: ["fullDate"],
		listItem: ["displayText", "value"],
		lastSelectedValue: ["val"],
		dateFormat: ["val"],
		lid: ["val"],
		calendar: ["val"],
		storeMappedDataAs: ["val"],
		checked: ["val"],
		checkedState: ["font", "char"],
		uncheckedState: ["font", "char"],
		sectionTitle: ["val"],
		doNotAllowInsertDeleteSection: ["val"]
	}, cc = {
		dataBinding: [
			"prefixMappings",
			"xpath",
			"storeItemID"
		],
		comboBox: ["listItem", "lastSelectedValue"],
		dropDownList: ["listItem", "lastSelectedValue"],
		date: [
			"dateFormat",
			"lid",
			"calendar",
			"storeMappedDataAs"
		],
		checkbox: [
			"checked",
			"checkedState",
			"uncheckedState"
		],
		repeatingSection: ["sectionTitle", "doNotAllowInsertDeleteSection"]
	};
	function uc(e) {
		return Array.from(e.childNodes).filter((e) => e.nodeType === e.ELEMENT_NODE);
	}
	function dc(e, t) {
		if (!t) return e;
		try {
			const n = new b.DOMParser({ onError: () => {
				throw new Error("Invalid SDT subtype XML");
			} }), r = n.parseFromString(t, "application/xml").documentElement, o = n.parseFromString(`<o:root xmlns:o="urn:oasis:sdt" xmlns:w="${Cr}" xmlns:w14="${_r}" xmlns:w15="${sc}">${e}</o:root>`, "application/xml"), i = o.documentElement ? uc(o.documentElement)[0] : void 0;
			if (!r || !i || r.localName !== i.localName || r.namespaceURI !== i.namespaceURI) return e;
			let a = !1;
			const s = (e, t) => {
				for (let i = 0; i < e.attributes.length; i += 1) {
					const n = e.attributes.item(i);
					"http://www.w3.org/2000/xmlns/" !== n.namespaceURI && "xmlns" !== n.name && (n.namespaceURI && ![
						"http://schemas.openxmlformats.org/wordprocessingml/2006/main",
						"http://schemas.microsoft.com/office/word/2010/wordml",
						sc
					].includes(n.namespaceURI) || !lc[e.localName ?? ""]?.includes(n.localName ?? n.name)) && ((n.namespaceURI ? t.hasAttributeNS(n.namespaceURI, n.localName ?? n.name) : t.hasAttribute(n.name)) || (n.namespaceURI ? t.setAttributeNS(n.namespaceURI, n.name, n.value) : t.setAttribute(n.name, n.value), a = !0));
				}
				const n = uc(e), r = uc(t), o = /* @__PURE__ */ new Map();
				for (const [i, l] of n.entries()) {
					const c = [
						"http://schemas.openxmlformats.org/wordprocessingml/2006/main",
						"http://schemas.microsoft.com/office/word/2010/wordml",
						sc
					].includes(l.namespaceURI ?? "") && cc[e.localName ?? ""]?.includes(l.localName ?? ""), u = `${l.namespaceURI}:${l.localName}`;
					if (c) {
						const e = o.get(u) ?? 0;
						o.set(u, e + 1);
						const t = r.filter((e) => e.namespaceURI === l.namespaceURI && e.localName === l.localName)[e];
						t && s(l, t);
					} else {
						const o = n.slice(i + 1).find((t) => {
							if (![
								"http://schemas.openxmlformats.org/wordprocessingml/2006/main",
								"http://schemas.microsoft.com/office/word/2010/wordml",
								sc
							].includes(t.namespaceURI ?? "") || !cc[e.localName ?? ""]?.includes(t.localName ?? "")) return !1;
							const o = n.slice(0, n.indexOf(t)).filter((e) => e.namespaceURI === t.namespaceURI && e.localName === t.localName).length;
							return !!r.filter((e) => e.namespaceURI === t.namespaceURI && e.localName === t.localName)[o];
						}), s = o ? n.slice(0, n.indexOf(o)).filter((e) => e.namespaceURI === o.namespaceURI && e.localName === o.localName).length : -1, c = o ? r.filter((e) => e.namespaceURI === o.namespaceURI && e.localName === o.localName)[s] : void 0;
						t.insertBefore(l.cloneNode(!0), c ?? null), a = !0;
					}
				}
			};
			return s(r, i), a ? new b.XMLSerializer().serializeToString(i) : e;
		} catch {
			return e;
		}
	}
	const pc = "xmlns:w15=\"http://schemas.microsoft.com/office/word/2012/wordml\"";
	function fc(e) {
		if (!(void 0 !== e.alias || void 0 !== e.tag || void 0 !== e.id || void 0 !== e.lock || void 0 !== e.appearance || void 0 !== e.showingPlcHdr || void 0 !== e.temporary || void 0 !== e.color || void 0 !== e.placeholderDocPart || void 0 !== e.dataBinding || void 0 !== e.subtype || void 0 !== e.repeatingSectionProperties || (e.unknownXml ?? "").length > 0)) return "<w:sdtPr/>";
		let t = "";
		return void 0 !== e.alias && (t += `<w:alias w:val="${Pr(e.alias)}"/>`), void 0 !== e.tag && (t += `<w:tag w:val="${Pr(e.tag)}"/>`), void 0 !== e.id && (t += `<w:id w:val="${Pr(e.id)}"/>`), void 0 !== e.lock && (t += `<w:lock w:val="${Pr(e.lock)}"/>`), void 0 !== e.placeholderDocPart && (t += `<w:placeholder><w:docPart w:val="${Pr(e.placeholderDocPart)}"/></w:placeholder>`), void 0 !== e.dataBinding && (t += function(e) {
			const t = [];
			void 0 !== e.prefixMappings && t.push(`w:prefixMappings="${Pr(e.prefixMappings)}"`);
			void 0 !== e.xpath && t.push(`w:xpath="${Pr(e.xpath)}"`);
			void 0 !== e.storeItemID && t.push(`w:storeItemID="${Pr(e.storeItemID)}"`);
			return dc(t.length > 0 ? `<w:dataBinding ${t.join(" ")}/>` : "<w:dataBinding/>", e.sourceXml);
		}(e.dataBinding)), void 0 !== e.temporary && (t += `<w:temporary w:val="${e.temporary ? "true" : "false"}"/>`), void 0 !== e.subtype && (t += dc(function(e, t) {
			switch (e.kind) {
				case "text": return void 0 === e.multiline ? "<w:text/>" : `<w:text w:multiLine="${e.multiline ? "1" : "0"}"/>`;
				case "richText": return "<w:richText/>";
				case "picture": return "<w:picture/>";
				case "group": return "<w:group/>";
				case "equation": return "<w:equation/>";
				case "citation": return "<w:citation/>";
				case "bibliography": return "<w:bibliography/>";
				case "repeatingSection": return function(e) {
					let t = "";
					void 0 !== e?.sectionTitle && (t += `<w15:sectionTitle w15:val="${Pr(e.sectionTitle)}"/>`);
					void 0 !== e?.doNotAllowInsertDeleteSection && (t += `<w15:doNotAllowInsertDeleteSection w15:val="${e.doNotAllowInsertDeleteSection ? "1" : "0"}"/>`);
					return t ? `<w15:repeatingSection ${pc}>${t}</w15:repeatingSection>` : `<w15:repeatingSection ${pc}/>`;
				}(t);
				case "repeatingSectionItem": return `<w15:repeatingSectionItem ${pc}/>`;
				case "comboBox":
				case "dropDownList": {
					const t = (e.listItems ?? []).map(hc).join(""), n = void 0 !== e.lastSelectedValue ? `<w:lastSelectedValue w:val="${Pr(e.lastSelectedValue)}"/>` : "";
					return `<w:${e.kind}>${t}${n}</w:${e.kind}>`;
				}
				case "date": {
					const t = void 0 !== e.fullDate ? ` w:fullDate="${Pr(e.fullDate)}"` : "";
					let n = "";
					return void 0 !== e.dateFormat && (n += `<w:dateFormat w:val="${Pr(e.dateFormat)}"/>`), void 0 !== e.lid && (n += `<w:lid w:val="${Pr(e.lid)}"/>`), void 0 !== e.calendar && (n += `<w:calendar w:val="${Pr(e.calendar)}"/>`), void 0 !== e.storeMappedDataAs && (n += `<w:storeMappedDataAs w:val="${Pr(e.storeMappedDataAs)}"/>`), `<w:date${t}>${n}</w:date>`;
				}
				case "checkbox": {
					let t = "";
					if (void 0 !== e.checked && (t += `<w14:checked w14:val="${e.checked ? "1" : "0"}"/>`), void 0 !== e.checkedStateFont || void 0 !== e.checkedStateChar) t += `<w14:checkedState${void 0 !== e.checkedStateFont ? ` w14:font="${Pr(e.checkedStateFont)}"` : ""}${void 0 !== e.checkedStateChar ? ` w14:char="${Pr(e.checkedStateChar)}"` : ""}/>`;
					if (void 0 !== e.uncheckedStateFont || void 0 !== e.uncheckedStateChar) t += `<w14:uncheckedState${void 0 !== e.uncheckedStateFont ? ` w14:font="${Pr(e.uncheckedStateFont)}"` : ""}${void 0 !== e.uncheckedStateChar ? ` w14:char="${Pr(e.uncheckedStateChar)}"` : ""}/>`;
					return `<w14:checkbox>${t}</w14:checkbox>`;
				}
				default: return e;
			}
		}(e.subtype, e.repeatingSectionProperties), e.subtypeSourceXml)), void 0 !== e.appearance && (t += `<w:appearance w:val="${Pr(e.appearance)}"/>`), void 0 !== e.showingPlcHdr && (t += `<w:showingPlcHdr w:val="${e.showingPlcHdr ? "true" : "false"}"/>`), void 0 !== e.color && (t += `<w:color w:val="${Pr(e.color)}"/>`), e.unknownXml && (t += e.unknownXml), `<w:sdtPr>${t}</w:sdtPr>`;
	}
	function hc(e) {
		return `<w:listItem${void 0 !== e.displayText ? ` w:displayText="${Pr(e.displayText)}"` : ""}${void 0 !== e.value ? ` w:value="${Pr(e.value)}"` : ""}/>`;
	}
	function mc(e, t) {
		const n = [];
		for (let r = 0; r < e.childNodes.length; r += 1) {
			const o = e.childNodes[r];
			o?.nodeType === o.ELEMENT_NODE && "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === o.namespaceURI && o.localName === t && n.push(o);
		}
		return n;
	}
	function gc(e, t) {
		const n = new b.DOMParser().parseFromString(`<oasis:root xmlns:oasis="urn:oasis:docx" xmlns:w="${Cr}" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml">${e}</oasis:root>`, "application/xml").documentElement;
		if (n) for (let r = 0; r < n.childNodes.length; r += 1) {
			const e = n.childNodes[r];
			if (e?.nodeType === e.ELEMENT_NODE && "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && e.localName === t) return e;
		}
	}
	function wc(e, t) {
		const n = e.ownerDocument;
		if (!n) return null;
		const r = n.createElementNS(Cr, "w:sdt"), o = gc(fc(t.sdtPr), "sdtPr");
		if (o && r.appendChild(o.cloneNode(!0)), t.sdtEndPrXml) {
			const e = gc(t.sdtEndPrXml, "sdtEndPr");
			e && r.appendChild(e.cloneNode(!0));
		}
		const i = n.createElementNS(Cr, "w:sdtContent");
		return r.appendChild(i), {
			sdt: r,
			content: i
		};
	}
	function bc(e, t) {
		let n = 0;
		for (; n < t.length;) {
			const r = t[n].wrappers[0];
			if (!r) {
				n += 1;
				continue;
			}
			let o = n + 1;
			for (; o < t.length && t[o].wrappers[0]?.groupId === r.groupId;) o += 1;
			const i = wc(e, r);
			if (!i) {
				n = o;
				continue;
			}
			e.insertBefore(i.sdt, t[n].element);
			const a = [];
			for (let e = n; e < o; e += 1) {
				const n = t[e];
				i.content.appendChild(n.element), a.push({
					element: n.element,
					wrappers: n.wrappers.slice(1)
				});
			}
			bc(i.content, a), n = o;
		}
	}
	function vc(e) {
		const t = [];
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			r?.nodeType === r.ELEMENT_NODE && t.push(r);
		}
		return t;
	}
	function yc(e) {
		return `${e.namespaceURI ?? ""}\0${function(e) {
			return e.localName ?? e.tagName;
		}(e)}`;
	}
	function xc(e, t, n) {
		const r = yc(e[t]);
		let o = 0;
		for (let i = 0; i < t; i += 1) yc(e[i]) === r && (o += 1);
		return n.filter((e) => yc(e) === r)[o];
	}
	function kc(e, t) {
		(function(e, t) {
			for (let n = 0; n < e.attributes.length; n += 1) {
				const r = e.attributes[n];
				if (!r || "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === r.namespaceURI || "http://schemas.openxmlformats.org/officeDocument/2006/relationships" === r.namespaceURI) continue;
				const o = r.localName ?? r.name;
				(r.namespaceURI ? t.hasAttributeNS(r.namespaceURI, o) : t.hasAttribute(r.name)) || (r.namespaceURI ? t.setAttributeNS(r.namespaceURI, r.name, r.value) : t.setAttribute(r.name, r.value));
			}
		})(e, t);
		const n = vc(e), r = vc(t);
		n.forEach((e, o) => {
			const i = xc(n, o, r);
			if ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI) return void (i && kc(e, i));
			if (i) return void kc(e, i);
			const a = n.slice(o + 1).map((e, t) => xc(n, o + t + 1, r)).find((e) => Boolean(e));
			t.insertBefore(e.cloneNode(!0), a ?? null);
		});
	}
	const Sc = /* @__PURE__ */ new Set([
		"tblStyle",
		"tblpPr",
		"tblOverlap",
		"bidiVisual",
		"tblStyleRowBandSize",
		"tblStyleColBandSize",
		"tblW",
		"jc",
		"tblCellSpacing",
		"tblInd",
		"tblBorders",
		"tblLayout",
		"tblCellMar",
		"tblLook",
		"tblCaption",
		"tblDescription",
		"tblPrChange"
	]), Nc = /* @__PURE__ */ new Set(["gridCol", "tblGridChange"]), Ec = /* @__PURE__ */ new Set([
		"tblW",
		"jc",
		"tblCellSpacing",
		"tblInd",
		"tblBorders",
		"tblLayout",
		"tblCellMar",
		"tblPrExChange"
	]), Ic = /* @__PURE__ */ new Set([
		"cnfStyle",
		"gridBefore",
		"gridAfter",
		"wBefore",
		"wAfter",
		"cantSplit",
		"trHeight",
		"tblHeader",
		"tblCellSpacing",
		"jc",
		"hidden",
		"ins",
		"del",
		"trPrChange"
	]), Tc = /* @__PURE__ */ new Set([
		"cnfStyle",
		"tcW",
		"gridSpan",
		"hMerge",
		"vMerge",
		"tcBorders",
		"shd",
		"noWrap",
		"tcMar",
		"textDirection",
		"tcFitText",
		"vAlign",
		"hideMark",
		"headers",
		"cellIns",
		"cellDel",
		"cellMerge",
		"tcPrChange"
	]);
	function Cc(e) {
		const t = [];
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			r?.nodeType === r.ELEMENT_NODE && t.push(r);
		}
		return t;
	}
	function $c(e) {
		return e.localName ?? e.tagName;
	}
	function Ac(e) {
		return `${e.namespaceURI ?? ""}\0${$c(e)}`;
	}
	function _c(e, t) {
		const n = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
		return "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === n?.namespaceURI && $c(n) === t ? n : void 0;
	}
	function Pc(e, t, n, r, o) {
		if (!e || function(e) {
			return Boolean(e && Ba(e.xml));
		}(e)) return t;
		if (e.semanticSignature === o) return e.xml;
		const i = _c(e.xml, n), a = function(e, t) {
			if (e) {
				const n = _c(e, t);
				if (n) return n;
			}
			return new b.DOMParser().parseFromString(`<w:${t} xmlns:w="${Cr}"/>`, "application/xml").documentElement;
		}(t, n);
		if (!i || !a) return t;
		(function(e, t) {
			for (let n = 0; n < e.attributes.length; n += 1) {
				const r = e.attributes.item(n);
				if (!r || "http://schemas.openxmlformats.org/officeDocument/2006/relationships" === r.namespaceURI) continue;
				const o = r.localName ?? r.name;
				(r.namespaceURI ? t.hasAttributeNS(r.namespaceURI, o) : t.hasAttribute(r.name)) || (r.namespaceURI ? t.setAttributeNS(r.namespaceURI, r.name, r.value) : t.setAttribute(r.name, r.value));
			}
		})(i, a);
		const s = Cc(i), l = Cc(a), c = /* @__PURE__ */ new Map();
		for (const f of l) {
			const e = Ac(f), t = c.get(e) ?? [];
			t.push(f), c.set(e, t);
		}
		const u = /* @__PURE__ */ new Map();
		for (const f of s) {
			const e = Ac(f), t = u.get(e) ?? 0;
			u.set(e, t + 1);
			const n = c.get(e)?.[t];
			n && kc(f, n);
		}
		const d = new Set(l.map(Ac)), p = s.filter((e) => !("http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && r.has($c(e)) || d.has(Ac(e))));
		for (const f of p) {
			const e = s.indexOf(f), t = s.slice(e + 1).find((e) => d.has(Ac(e))), n = t ? Cc(a).find((e) => Ac(e) === Ac(t)) ?? null : null;
			a.insertBefore(f.cloneNode(!0), n);
		}
		return t || function(e) {
			for (let t = 0; t < e.attributes.length; t += 1) {
				const n = e.attributes.item(t);
				if (n && "http://www.w3.org/2000/xmlns/" !== n.namespaceURI) return !0;
			}
			return !1;
		}(a) || 0 !== Cc(a).length ? new b.XMLSerializer().serializeToString(a) : "";
	}
	function Rc(e) {
		const t = [];
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			r?.nodeType === r.ELEMENT_NODE && t.push(r);
		}
		return t;
	}
	function Mc(e, t) {
		return Rc(e).filter((e) => "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && e.localName === t);
	}
	function Dc(e, t) {
		return Mc(e, t)[0];
	}
	function Lc(e, t) {
		const n = new b.DOMParser().parseFromString(`<oasis:root xmlns:oasis="urn:oasis:docx" xmlns:w="${Cr}">${e}</oasis:root>`, "application/xml").documentElement;
		if (n) return n ? Rc(n).find((e) => "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && e.localName === t) : void 0;
	}
	function Oc(e) {
		return e ? new b.XMLSerializer().serializeToString(e) : "";
	}
	function Fc(e) {
		return /\br:(?:id|embed|link)\s*=/.test(e);
	}
	function Bc(e) {
		const t = /* @__PURE__ */ new Map();
		let n = 0;
		for (const r of e) "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === r.namespaceURI && ("tblPr" === r.localName || "tblGrid" === r.localName ? t.set(r, r.localName) : "tr" === r.localName && (t.set(r, `tr:${n}`), n += 1));
		return t;
	}
	function Uc(e, t, n, r, o) {
		if (!n) return void (t && e.removeChild(t));
		const i = Lc(n, r);
		i && (t ? e.replaceChild(i.cloneNode(!0), t) : e.insertBefore(i.cloneNode(!0), o));
	}
	function zc(e, t) {
		const n = Dc(t, "tblPr"), r = Dc(t, "tblGrid"), o = Dc(t, "tr") ?? null;
		Uc(t, n, function(e, t) {
			return Pc(os(e)?.tableProperties, t, "tblPr", Sc, Ja(e));
		}(e, Oc(n)), "tblPr", r ?? o);
		const i = Dc(t, "tblGrid");
		Uc(t, i, function(e, t) {
			return Pc(os(e)?.tableGrid, t, "tblGrid", Nc, Qa(e));
		}(e, Oc(i)), "tblGrid", Dc(t, "tr") ?? null);
	}
	function jc(e, t) {
		const n = Mc(t, "tr");
		n.length === e.rows.length && n.forEach((t, n) => {
			const r = e.rows[n], o = Dc(t, "tblPrEx"), i = Dc(t, "trPr"), a = Dc(t, "tc") ?? null;
			Uc(t, o, function(e, t) {
				return Pc(ns(e)?.propertyExceptions, t, "tblPrEx", Ec, es(e));
			}(r, Oc(o)), "tblPrEx", i ?? a);
			const s = Dc(t, "trPr");
			var l;
			Uc(t, s, (l = function(e, t) {
				return Pc(ns(e)?.rowProperties, t, "trPr", Ic, Ka(e));
			}(r, Oc(s)), l.replace(/(<w:jc\b[^>]*\bw:val=")(?<value>start|end)("[^>]*\/?>)/g, (e, t, n, r) => `${t}${"start" === n ? "left" : "right"}${r}`)), "trPr", Dc(t, "tc") ?? null);
			const c = Mc(t, "tc");
			c.length === r.cells.length && c.forEach((e, t) => {
				const n = r.cells[t], o = Dc(e, "tcPr");
				Uc(e, o, function(e, t) {
					return Pc(function(e) {
						return e.ooxmlSource;
					}(e)?.cellProperties, t, "tcPr", Tc, ts(e));
				}(n, Oc(o)), "tcPr", Dc(e, "p") ?? Dc(e, "tbl") ?? null);
			});
		});
	}
	function Hc(e) {
		for (const t of Mc(e, "tr")) for (const e of Mc(t, "tc")) {
			for (const r of Mc(e, "tbl")) Hc(r);
			const t = Rc(e), n = t[t.length - 1];
			if ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" === n?.namespaceURI && "tbl" === n.localName) {
				const t = e.ownerDocument;
				t && e.appendChild(t.createElementNS(Cr, "w:p"));
			}
		}
	}
	function qc(e, t) {
		const n = ac(e, t), r = Lc(n, "tbl");
		return r ? (function(e, t) {
			const n = os(e)?.xml;
			if (!n) return;
			const r = Lc(n, "tbl");
			if (!r) return;
			(function(e, t) {
				for (let n = 0; n < e.attributes.length; n += 1) {
					const r = e.attributes.item(n);
					if (!r || "http://schemas.openxmlformats.org/officeDocument/2006/relationships" === r.namespaceURI) continue;
					const o = r.localName ?? r.name;
					(r.namespaceURI ? t.hasAttributeNS(r.namespaceURI, o) : t.hasAttribute(r.name)) || (r.namespaceURI ? t.setAttributeNS(r.namespaceURI, r.name, r.value) : t.setAttribute(r.name, r.value));
				}
			})(r, t);
			const o = Rc(r), i = Rc(t), a = o.filter((e) => "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && "tr" === e.localName), s = i.filter((e) => "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && "tr" === e.localName);
			if (a.length !== s.length) return;
			const l = Bc(o), c = new Map([...Bc(i)].map(([e, t]) => [t, e]));
			for (let u = 0; u < o.length; u += 1) {
				const e = o[u];
				if (l.has(e)) continue;
				if (Fc(Oc(e))) continue;
				const n = o.slice(u + 1).map((e) => l.get(e)).find((e) => Boolean(e)), r = n ? c.get(n) ?? null : null;
				t.insertBefore(e.cloneNode(!0), r);
			}
		}(e, r), zc(e, r), jc(e, r), Hc(r), function(e, t) {
			const n = mc(t, "tr");
			if (n.length === e.rows.length) {
				for (let t = 0; t < n.length; t += 1) {
					const r = n[t], o = e.rows[t], i = mc(r, "tc");
					i.length === o.cells.length && bc(r, i.map((e, t) => ({
						element: e,
						wrappers: o.cells[t].sdtWrappers ?? []
					})));
				}
				bc(t, n.map((t, n) => ({
					element: t,
					wrappers: e.rows[n].sdtWrappers ?? []
				})));
			}
		}(e, r), new b.XMLSerializer().serializeToString(r).replace(`<w:tbl xmlns:w="${Cr}"`, "<w:tbl")) : n;
	}
	const Wc = `xmlns:oasis="urn:oasis:docx" xmlns:w="${Cr}" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"`;
	function Xc(e) {
		const t = [];
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			r?.nodeType === r.ELEMENT_NODE && t.push(r);
		}
		return t;
	}
	function Vc(e, t, n) {
		const r = e.ownerDocument;
		if (!r) return;
		const o = r.createElementNS(Cr, `w:${n}`);
		for (let i = 0; i < t.attributes.length; i += 1) {
			const e = t.attributes.item(i);
			e && (e.namespaceURI ? o.setAttributeNS(e.namespaceURI, e.name, e.value) : o.setAttribute(e.name, e.value));
		}
		for (; t.firstChild;) o.appendChild(t.firstChild);
		e.replaceChild(o, t);
	}
	function Gc(e) {
		const t = function(e) {
			const t = new b.DOMParser().parseFromString(`<oasis:root ${Wc}>${e}</oasis:root>`, "application/xml").documentElement;
			if (!t) return;
			const n = Xc(t);
			if (1 !== n.length) return;
			const r = n[0];
			return "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === r.namespaceURI && "r" === r.localName ? r : void 0;
		}(e);
		if (!t) return e;
		const n = Xc(t), r = n.filter((e) => "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && "t" === e.localName);
		if (r.length > 0) {
			for (const e of n) "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && "delText" === e.localName && t.removeChild(e);
			for (const e of r) Vc(t, e, "delText");
		}
		const o = Xc(t), i = o.filter((e) => "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && "instrText" === e.localName);
		if (i.length > 0) {
			for (const e of o) "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && "delInstrText" === e.localName && t.removeChild(e);
			for (const e of i) Vc(t, e, "delInstrText");
		}
		return new b.XMLSerializer().serializeToString(t);
	}
	function Zc(e) {
		return /^\d+$/.test(e) ? e : String(Array.from(e).reduce((e, t) => 31 * e + t.charCodeAt(0) >>> 0, 0));
	}
	function Yc(e) {
		const t = Number.isFinite(e.date) ? new Date(e.date).toISOString() : (/* @__PURE__ */ new Date(0)).toISOString();
		return `w:id="${Zc(e.id)}" w:author="${Pr(e.author)}" w:date="${t}"`;
	}
	function Jc(e) {
		if (!e || 0 === e.length) return "";
		const t = e.map((e) => {
			const t = Dr(e.position);
			if (null === t) return "";
			const n = [`w:val="${e.type}"`, `w:pos="${t}"`];
			return e.leader && "none" !== e.leader ? n.push(`w:leader="${e.leader}"`) : "none" === e.leader && n.push("w:leader=\"none\""), `<w:tab ${n.join(" ")}/>`;
		}).filter(Boolean);
		return t.length > 0 ? `<w:tabs>${t.join("")}</w:tabs>` : "";
	}
	function Qc(e) {
		const t = [];
		e.framePrXml && t.push(e.framePrXml), e.suppressLineNumbers && t.push("<w:suppressLineNumbers/>"), e.suppressAutoHyphens && t.push("<w:suppressAutoHyphens/>"), e.bidi && t.push("<w:bidi/>"), !1 === e.kinsoku && t.push("<w:kinsoku w:val=\"0\"/>"), !1 === e.wordWrap && t.push("<w:wordWrap w:val=\"0\"/>"), !1 === e.overflowPunct && t.push("<w:overflowPunct w:val=\"0\"/>"), e.topLinePunct && t.push("<w:topLinePunct/>"), !1 === e.autoSpaceDE && t.push("<w:autoSpaceDE w:val=\"0\"/>"), !1 === e.autoSpaceDN && t.push("<w:autoSpaceDN w:val=\"0\"/>"), !1 === e.adjustRightInd && t.push("<w:adjustRightInd w:val=\"0\"/>"), e.textAlignment && t.push(`<w:textAlignment w:val="${e.textAlignment}"/>`), e.textboxTightWrap && t.push(`<w:textboxTightWrap w:val="${e.textboxTightWrap}"/>`), null != e.divId && t.push(`<w:divId w:val="${e.divId}"/>`);
		const n = (r = e.conditionalStyle) ? `<w:cnfStyle w:val="${ho.map(([, e]) => r[e] ? "1" : "0").join("")}"/>` : "";
		var r;
		return n && t.push(n), t;
	}
	function Kc(e) {
		const { propertyRevision: t, styleId: n, ...r } = e.previous, o = tu(r), i = o ? o.slice(7, -8) : "", a = n ? `<w:pStyle w:val="${Pr(n)}"/>` : "";
		return `<w:pPrChange ${Yc(e)}><w:pPr>${a}${i}</w:pPr></w:pPrChange>`;
	}
	function eu(e) {
		return "justify" === e ? "both" : String(e);
	}
	function tu(e, t) {
		const n = [];
		if (t && n.push(t), e.align && n.push(`<w:jc w:val="${eu(e.align)}"/>`), void 0 !== e.spacingBefore || void 0 !== e.spacingAfter || void 0 !== e.lineHeight) {
			const t = [], r = Mr(e.spacingBefore), o = Mr(e.spacingAfter), i = void 0 !== e.lineHeight && null !== e.lineHeight && Number.isFinite(e.lineHeight), a = "exact" === e.lineRule || "atLeast" === e.lineRule, s = i ? a ? Rr(e.lineHeight, 0) : Math.round(240 * e.lineHeight) : null;
			null !== r && t.push(`w:before="${r}"`), null !== o && t.push(`w:after="${o}"`), null !== s && t.push(`w:line="${s}"`), null !== s && a && t.push(`w:lineRule="${e.lineRule}"`), t.length > 0 && n.push(`<w:spacing ${t.join(" ")}/>`);
		}
		if (void 0 !== e.indentLeft || void 0 !== e.indentRight || void 0 !== e.indentFirstLine || void 0 !== e.indentHanging) {
			const t = [], r = Mr(e.indentLeft), o = Mr(e.indentRight), i = Mr(e.indentFirstLine), a = Mr(e.indentHanging);
			null !== r && t.push(`w:left="${r}"`), null !== o && t.push(`w:right="${o}"`), null !== i && t.push(`w:firstLine="${i}"`), null !== a && t.push(`w:hanging="${a}"`), t.length > 0 && n.push(`<w:ind ${t.join(" ")}/>`);
		}
		const r = Jc(e.tabs);
		r && n.push(r), e.pageBreakBefore && n.push("<w:pageBreakBefore/>"), e.keepWithNext && n.push("<w:keepNext/>"), e.keepLinesTogether && n.push("<w:keepLines/>"), !1 === e.widowControl && n.push("<w:widowControl w:val=\"0\"/>"), e.contextualSpacing && n.push("<w:contextualSpacing/>"), e.mirrorIndents && n.push("<w:mirrorIndents/>");
		const o = jl(e);
		return o && n.push(o), e.shading && n.push(Or(e.shading)), e.textDirection && n.push(`<w:textDirection w:val="${e.textDirection}"/>`), null != e.outlineLevel && n.push(`<w:outlineLvl w:val="${e.outlineLevel}"/>`), n.push(...Qc(e)), e.propertyRevision && n.push(Kc(e.propertyRevision)), n.length > 0 ? `<w:pPr>${Ul(n, Ml)}</w:pPr>` : "";
	}
	function nu(e, t, n, r) {
		const o = [], i = function(e, t) {
			const n = De(e.style, t);
			return {
				align: n.align,
				spacingBefore: n.spacingBefore,
				spacingAfter: n.spacingAfter,
				contextualSpacing: n.contextualSpacing,
				lineHeight: n.lineHeight,
				lineRule: n.lineRule,
				indentLeft: n.indentLeft,
				indentRight: n.indentRight,
				indentFirstLine: n.indentFirstLine,
				indentHanging: n.indentHanging,
				mirrorIndents: n.mirrorIndents,
				pageBreakBefore: n.pageBreakBefore,
				keepWithNext: n.keepWithNext,
				keepLinesTogether: n.keepLinesTogether,
				widowControl: n.widowControl,
				shading: n.shading,
				borderTop: n.borderTop,
				borderRight: n.borderRight,
				borderBottom: n.borderBottom,
				borderLeft: n.borderLeft,
				tabs: n.tabs,
				textDirection: n.textDirection,
				outlineLevel: n.outlineLevel,
				suppressLineNumbers: n.suppressLineNumbers,
				suppressAutoHyphens: n.suppressAutoHyphens,
				bidi: n.bidi,
				kinsoku: n.kinsoku,
				wordWrap: n.wordWrap,
				overflowPunct: n.overflowPunct,
				topLinePunct: n.topLinePunct,
				autoSpaceDE: n.autoSpaceDE,
				autoSpaceDN: n.autoSpaceDN,
				adjustRightInd: n.adjustRightInd,
				textAlignment: n.textAlignment,
				textboxTightWrap: n.textboxTightWrap,
				divId: n.divId,
				conditionalStyle: n.conditionalStyle,
				borderBetween: n.borderBetween,
				borderBar: n.borderBar,
				framePrXml: n.framePrXml,
				propertyRevision: e.style?.propertyRevision
			};
		}(e, n), a = e.style?.align ?? r?.align ?? i.align;
		if (e.style?.styleId && o.push(`<w:pStyle w:val="${Pr(e.style.styleId)}"/>`), a && o.push(`<w:jc w:val="${eu(a)}"/>`), void 0 !== i.spacingBefore || void 0 !== i.spacingAfter || void 0 !== i.lineHeight) {
			const e = [], t = Mr(i.spacingBefore), n = Mr(i.spacingAfter), r = void 0 !== i.lineHeight && null !== i.lineHeight && Number.isFinite(i.lineHeight), a = "exact" === i.lineRule || "atLeast" === i.lineRule, s = r ? a ? Rr(i.lineHeight, 0) : Math.round(240 * i.lineHeight) : null;
			null !== t && e.push(`w:before="${t}"`), null !== n && e.push(`w:after="${n}"`), null !== s && e.push(`w:line="${s}"`), null !== s && a && e.push(`w:lineRule="${i.lineRule}"`), e.length > 0 && o.push(`<w:spacing ${e.join(" ")}/>`);
		}
		if (void 0 !== i.indentLeft || void 0 !== i.indentRight || void 0 !== i.indentFirstLine || void 0 !== i.indentHanging) {
			const e = [], t = Mr(i.indentLeft), n = Mr(i.indentRight), r = Mr(i.indentFirstLine), a = Mr(i.indentHanging);
			null !== t && e.push(`w:left="${t}"`), null !== n && e.push(`w:right="${n}"`), null !== r && e.push(`w:firstLine="${r}"`), null !== a && e.push(`w:hanging="${a}"`), e.length > 0 && o.push(`<w:ind ${e.join(" ")}/>`);
		}
		const s = Jc(i.tabs);
		s && o.push(s), i.pageBreakBefore && o.push("<w:pageBreakBefore/>"), i.keepWithNext && o.push("<w:keepNext/>"), i.keepLinesTogether && o.push("<w:keepLines/>"), !1 === i.widowControl && o.push("<w:widowControl w:val=\"0\"/>"), i.contextualSpacing && o.push("<w:contextualSpacing/>"), i.mirrorIndents && o.push("<w:mirrorIndents/>");
		const l = jl(i);
		l && o.push(l), i.shading && o.push(Or(i.shading)), i.textDirection && o.push(`<w:textDirection w:val="${i.textDirection}"/>`), null != i.outlineLevel && o.push(`<w:outlineLvl w:val="${i.outlineLevel}"/>`), o.push(...Qc(i));
		const c = t.get(e.id), u = e.numberingRevision ? `<w:numberingChange ${Yc(e.numberingRevision)}${void 0 !== e.numberingRevision.original ? ` w:original="${Pr(e.numberingRevision.original)}"` : ""}/>` : "";
		if (c || u) {
			const e = c ? `<w:ilvl w:val="${c.level}"/><w:numId w:val="${c.numId}"/>` : "";
			o.push(`<w:numPr>${e}${u}</w:numPr>`);
		}
		return e.style?.propertyRevision && o.push(Kc(e.style.propertyRevision)), o.length > 0 ? `<w:pPr>${Ul(o, Ml)}</w:pPr>` : "";
	}
	function ru(e) {
		let t = e.trim();
		for (let n = 0; n < 3; n++) {
			const e = /^(?:"([^"]*)"|'([^']*)'|([^,]*))/.exec(t);
			if (!e) break;
			const n = (e[1] ?? e[2] ?? e[3] ?? "").trim();
			if (!/,\s*(?:sans-serif|serif|monospace|system-ui)\s*$/i.test(n)) return {
				"sans-serif": "Calibri",
				serif: "Times New Roman",
				monospace: "Courier New",
				"system-ui": "Calibri"
			}[n.toLowerCase()] ?? (n && n.length <= 31 ? n : "Calibri");
			t = n;
		}
		return "Calibri";
	}
	const ou = {
		black: [
			0,
			0,
			0
		],
		blue: [
			0,
			0,
			255
		],
		cyan: [
			0,
			255,
			255
		],
		green: [
			0,
			128,
			0
		],
		magenta: [
			255,
			0,
			255
		],
		red: [
			255,
			0,
			0
		],
		yellow: [
			255,
			255,
			0
		],
		white: [
			255,
			255,
			255
		],
		darkBlue: [
			0,
			0,
			139
		],
		darkCyan: [
			0,
			139,
			139
		],
		darkGreen: [
			0,
			100,
			0
		],
		darkMagenta: [
			139,
			0,
			139
		],
		darkRed: [
			139,
			0,
			0
		],
		darkYellow: [
			184,
			134,
			11
		],
		darkGray: [
			169,
			169,
			169
		],
		lightGray: [
			211,
			211,
			211
		]
	}, iu = {
		ffff00: "yellow",
		fef08a: "yellow",
		ff0000: "red",
		"00ff00": "green",
		"0000ff": "blue",
		"00ffff": "cyan",
		ff00ff: "magenta",
		"000000": "black",
		ffffff: "white"
	}, au = "http://schemas.openxmlformats.org/markup-compatibility/2006";
	function su(e) {
		return `<w14:solidFill><w14:srgbClr w14:val="${Lr(e)}"/></w14:solidFill>`;
	}
	function lu(e) {
		return "solid" === e.type ? su(e.color) : `<w14:gradFill><w14:gsLst>${e.stops.map((e) => {
			const t = Lr(e.color);
			return `<w14:gs w14:pos="${Math.round(e.position * ae)}"><w14:srgbClr w14:val="${t}">${void 0 !== e.alpha ? `<w14:alpha w14:val="${Math.round(e.alpha * ae)}"/>` : ""}</w14:srgbClr></w14:gs>`;
		}).join("")}</w14:gsLst><w14:lin w14:ang="${Math.round((e.angle ?? 0) * se)}" w14:scaled="0"/></w14:gradFill>`;
	}
	function cu(e, t) {
		return `<w14:srgbClr w14:val="${Lr(e)}">${void 0 !== t ? `<w14:alpha w14:val="${Math.round(t * ae)}"/>` : ""}</w14:srgbClr>`;
	}
	function uu(e) {
		return `<mc:AlternateContent xmlns:mc="${au}"><mc:Choice Requires="w14">${e}</mc:Choice><mc:Fallback/></mc:AlternateContent>`;
	}
	function du(e) {
		return null != e && Number.isFinite(e) ? Math.round(20 * e) : null;
	}
	const pu = function(e) {
		if (!e) return null;
		const t = Er(e);
		return Nr.test(t) ? [
			Number.parseInt(t.slice(0, 2), 16),
			Number.parseInt(t.slice(2, 4), 16),
			Number.parseInt(t.slice(4, 6), 16)
		] : null;
	};
	function fu(e) {
		if (!e) return "";
		const t = [];
		e.styleId && t.push(`<w:rStyle w:val="${Pr(e.styleId)}"/>`);
		const n = (e, ...n) => {
			if (null != e) for (const r of n) t.push(e ? `<w:${r}/>` : `<w:${r} w:val="0"/>`);
		};
		if (n(e.bold, "b", "bCs"), n(e.italic, "i", "iCs"), e.underline) {
			const n = e.underlineStyle ?? "single", r = e.underlineColor ? ` w:color="${Lr(e.underlineColor, "auto")}"` : "";
			t.push(`<w:u w:val="${Pr(n)}"${r}/>`);
		} else !1 === e.underline && t.push("<w:u w:val=\"none\"/>");
		if (n(e.strike, "strike"), n(e.doubleStrike, "dstrike"), n(e.outline, "outline"), n(e.shadow, "shadow"), n(e.emboss, "emboss"), n(e.imprint, "imprint"), n(e.smallCaps, "smallCaps"), n(e.allCaps, "caps"), n(e.hidden, "vanish"), n(e.noProof, "noProof"), n(e.webHidden, "webHidden"), n(e.specVanish, "specVanish"), !1 === e.snapToGrid && t.push("<w:snapToGrid w:val=\"0\"/>"), e.textEffect && t.push(`<w:effect w:val="${Pr(e.textEffect)}"/>`), e.textBorder && t.push(`<w:bdr ${zl(e.textBorder)}`), void 0 !== e.characterScale && null !== e.characterScale && Number.isFinite(e.characterScale) && t.push(`<w:w w:val="${Math.max(1, Math.round(e.characterScale))}"/>`), void 0 !== e.characterSpacing && null !== e.characterSpacing) {
			const n = du(e.characterSpacing);
			null !== n && t.push(`<w:spacing w:val="${n}"/>`);
		}
		void 0 !== e.baselineShift && null !== e.baselineShift && Number.isFinite(e.baselineShift) && t.push(`<w:position w:val="${Math.round(2 * e.baselineShift)}"/>`), void 0 !== e.kerningThreshold && null !== e.kerningThreshold && Number.isFinite(e.kerningThreshold) && t.push(`<w:kern w:val="${Math.max(0, Math.round(2 * e.kerningThreshold))}"/>`);
		const r = function(e) {
			switch (e) {
				case "none": return "none";
				case "standard": return "standard";
				case "contextual": return "contextual";
				case "historical": return "historical";
				case "standardContextual": return "standardContextual";
				default: return null;
			}
		}(e.ligatures);
		r && t.push(`<w14:ligatures w14:val="${r}"/>`);
		const o = function(e) {
			switch (e) {
				case "proportional": return "proportional";
				case "tabular": return "tabular";
				default: return null;
			}
		}(e.numberSpacing);
		o && t.push(`<w14:numSpacing w14:val="${o}"/>`);
		const i = function(e) {
			switch (e) {
				case "lining": return "lining";
				case "oldStyle": return "oldStyle";
				default: return null;
			}
		}(e.numberForm);
		i && t.push(`<w14:numForm w14:val="${i}"/>`);
		const a = function(e) {
			return "number" != typeof e || e < 1 || e > 20 ? null : (1 << e - 1).toString(16).toUpperCase().padStart(8, "0");
		}(e.stylisticSet);
		if (a && t.push(`<w14:stylisticSets w14:val="${a}"/>`), void 0 !== e.contextualAlternates && t.push(`<w14:cntxtAlts w14:val="${e.contextualAlternates ? 1 : 0}"/>`), e.superscript ? t.push("<w:vertAlign w:val=\"superscript\"/>") : e.subscript ? t.push("<w:vertAlign w:val=\"subscript\"/>") : !1 !== e.superscript && !1 !== e.subscript || t.push("<w:vertAlign w:val=\"baseline\"/>"), e.fontFamily && t.push(`<w:rFonts w:ascii="${Pr(ru(e.fontFamily))}" w:hAnsi="${Pr(ru(e.fontFamily))}" w:cs="${Pr(ru(e.fontFamily))}"/>`), void 0 !== e.fontSize && null !== e.fontSize) {
			const n = function(e) {
				return null != e && Number.isFinite(e) ? Math.round(e / 96 * 72 * 2) : null;
			}(e.fontSize);
			null !== n && t.push(`<w:sz w:val="${n}"/>`, `<w:szCs w:val="${n}"/>`);
		}
		if (e.textFill) {
			const n = "solid" === e.textFill.type ? e.textFill.color : e.color;
			t.push(function(e, t) {
				const n = lu(e), r = Lr(t ?? "000000");
				return `<mc:AlternateContent xmlns:mc="${au}"><mc:Choice Requires="w14"><w14:textFill>${n}</w14:textFill></mc:Choice><mc:Fallback><w:color w:val="${r}"/></mc:Fallback></mc:AlternateContent>`;
			}(e.textFill, n ?? null));
		} else e.color && t.push(`<w:color w:val="${Lr(e.color, "auto")}"/>`);
		if (e.textOutline && t.push(function(e) {
			const t = Math.round(Math.max(0, e.widthPt) * oe), n = e.fill ? lu(e.fill) : e.color ? su(e.color) : "";
			return `<mc:AlternateContent xmlns:mc="${au}"><mc:Choice Requires="w14"><w14:textOutline w14:w="${t}" w14:cap="flat" w14:cmpd="sng" w14:algn="ctr">` + n + "</w14:textOutline></mc:Choice><mc:Fallback><w:outline/></mc:Fallback></mc:AlternateContent>";
		}(e.textOutline)), e.textShadow && t.push(function(e) {
			const t = Math.round(Math.max(0, e.blurPt) * oe), n = Math.round(Math.max(0, e.distPt) * oe), r = Math.round(e.dirDeg * se), o = cu(e.color, e.alpha);
			return `<mc:AlternateContent xmlns:mc="${au}"><mc:Choice Requires="w14"><w14:shadow w14:blurRad="${t}" w14:dist="${n}" w14:dir="${r}" w14:sx="100000" w14:sy="100000" w14:kx="0" w14:ky="0" w14:algn="ctr">` + o + "</w14:shadow></mc:Choice><mc:Fallback><w:shadow/></mc:Fallback></mc:AlternateContent>";
		}(e.textShadow)), e.glow && t.push(function(e) {
			const t = Math.round(Math.max(0, e.radiusPt) * oe), n = cu(e.color, e.alpha);
			return `<mc:AlternateContent xmlns:mc="${au}"><mc:Choice Requires="w14"><w14:glow w14:rad="${t}">${n}</w14:glow></mc:Choice><mc:Fallback/></mc:AlternateContent>`;
		}(e.glow)), e.reflection && t.push(function(e) {
			const t = Math.round(Math.max(0, e.blurPt) * oe), n = Math.round(e.startAlpha * ae), r = Math.round(e.startPos * ae), o = Math.round(e.endAlpha * ae), i = Math.round(e.endPos * ae), a = Math.round(Math.max(0, e.distPt) * oe);
			return `<mc:AlternateContent xmlns:mc="${au}"><mc:Choice Requires="w14"><w14:reflection w14:blurRad="${t}" w14:stA="${n}" w14:stPos="${r}" w14:endA="${o}" w14:endPos="${i}" w14:dist="${a}" w14:dir="5400000" w14:fadeDir="5400000" w14:sx="100000" w14:sy="-100000" w14:kx="0" w14:ky="0" w14:algn="bl"/></mc:Choice><mc:Fallback/></mc:AlternateContent>`;
		}(e.reflection)), e.scene3dXml && t.push(uu(e.scene3dXml)), e.props3dXml && t.push(uu(e.props3dXml)), e.highlight && t.push(`<w:highlight w:val="${Pr(function(e) {
			if (e in ou) return e;
			const t = (Tr(e) ?? e).trim().replace(/^#/, "").toLowerCase(), n = iu[t];
			if (n) return n;
			const r = pu(t);
			if (!r) return "yellow";
			let o = "yellow", i = Number.POSITIVE_INFINITY;
			for (const [a, s] of Object.entries(ou)) {
				const e = (s[0] - r[0]) ** 2 + (s[1] - r[1]) ** 2 + (s[2] - r[2]) ** 2;
				e < i && (i = e, o = a);
			}
			return o;
		}(e.highlight))}"/>`), e.shading && t.push(Or(e.shading)), void 0 !== e.fitText && null !== e.fitText && Number.isFinite(e.fitText)) {
			const n = du(e.fitText);
			null !== n && n > 0 && t.push(`<w:fitText w:val="${n}"/>`);
		}
		if (n(e.rtl, "rtl"), n(e.complexScript, "cs"), e.emphasisMark && t.push(`<w:em w:val="${Pr(e.emphasisMark)}"/>`), e.language) {
			const n = [];
			e.language.value && n.push(`w:val="${Pr(e.language.value)}"`), e.language.eastAsia && n.push(`w:eastAsia="${Pr(e.language.eastAsia)}"`), e.language.bidi && n.push(`w:bidi="${Pr(e.language.bidi)}"`), n.length > 0 && t.push(`<w:lang ${n.join(" ")}/>`);
		}
		return e.propertyRevision && t.push(function(e) {
			const { propertyRevision: t, styleId: n, ...r } = e.previous, o = fu(r), i = o ? o.slice(7, -8) : "", a = n ? `<w:rStyle w:val="${Pr(n)}"/>` : "";
			return `<w:rPrChange ${Yc(e)}><w:rPr>${a}${i}</w:rPr></w:rPrChange>`;
		}(e.propertyRevision)), t.length > 0 ? `<w:rPr>${Ul(t, Dl)}</w:rPr>` : "";
	}
	function hu(e) {
		return 0 === e.length ? "" : `<w:t${t = e, /^\s|\s$/.test(t) || t.includes("  ") ? " xml:space=\"preserve\"" : ""}>${Pr(e)}</w:t>`;
		var t;
	}
	function mu(e) {
		if (0 === e.length) return "<w:t></w:t>";
		let t = "", n = "";
		for (const r of e) "\n" !== r ? "\v" !== r ? "	" !== r ? "‑" !== r ? "­" !== r ? n += r : (t += hu(n), n = "", t += "<w:softHyphen/>") : (t += hu(n), n = "", t += "<w:noBreakHyphen/>") : (t += hu(n), n = "", t += "<w:tab/>") : (t += hu(n), n = "", t += "<w:br w:type=\"column\"/>") : (t += hu(n), n = "", t += "<w:br/>");
		return t += hu(n), t || "<w:t></w:t>";
	}
	function gu(e, t) {
		return e ?? t ? "1" : "0";
	}
	function wu(e, t, n) {
		const r = Pr(t?.relativeFrom ?? n);
		return t?.align ? `<wp:${e} relativeFrom="${r}"><wp:align>${Pr(t.align)}</wp:align></wp:${e}>` : `<wp:${e} relativeFrom="${r}"><wp:posOffset>${t?.offset ?? 0}</wp:posOffset></wp:${e}>`;
	}
	function bu(e) {
		if (!e || e.length < 3) return "";
		const t = (e) => Math.round(21600 * Math.min(1, Math.max(0, e))), n = (e, n) => `<wp:${n} x="${t(e.x)}" y="${t(e.y)}"/>`, r = e[0];
		return `<wp:wrapPolygon edited="0">${[
			n(r, "start"),
			...e.slice(1).map((e) => n(e, "lineTo")),
			n(r, "lineTo")
		].join("")}</wp:wrapPolygon>`;
	}
	function vu(e) {
		const { cx: t, cy: n, floating: r, docPrId: o, docPrName: i, altAttr: a, graphicXml: s } = e, l = Pr(i);
		if (!r) return `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${t}" cy="${n}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${o}" name="${l}"${a}/>${s}</wp:inline></w:drawing>`;
		const c = r.distT ?? 0, u = r.distB ?? 0, d = r.distL ?? 0, p = r.distR ?? 0, f = wu("positionH", r.positionH, "column"), h = wu("positionV", r.positionV, "paragraph"), m = function(e, t, n) {
			const r = ` wrapText="${t ?? "bothSides"}"`;
			switch (e) {
				case "square": return `<wp:wrapSquare${r}/>`;
				case "tight": {
					const e = bu(n);
					return e ? `<wp:wrapTight${r}>${e}</wp:wrapTight>` : `<wp:wrapTight${r}/>`;
				}
				case "through": {
					const e = bu(n);
					return e ? `<wp:wrapThrough${r}>${e}</wp:wrapThrough>` : `<wp:wrapThrough${r}/>`;
				}
				case "topAndBottom": return "<wp:wrapTopAndBottom/>";
				default: return "<wp:wrapNone/>";
			}
		}(r.wrap, r.wrapText, e.wrapPolygon);
		return `<w:drawing><wp:anchor distT="${c}" distB="${u}" distL="${d}" distR="${p}" simplePos="${gu(r.simplePos, !1)}" relativeHeight="${r.relativeHeight ?? 0}" behindDoc="${gu(r.behindDoc, !1)}" locked="${gu(r.locked, !1)}" layoutInCell="${gu(r.layoutInCell, !0)}" allowOverlap="${gu(r.allowOverlap, !0)}"><wp:simplePos x="0" y="0"/>${f}${h}<wp:extent cx="${t}" cy="${n}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>${m}<wp:docPr id="${o}" name="${l}"${a}/>${s}</wp:anchor></w:drawing>`;
	}
	function yu(e, t, n, r) {
		const o = n.images.find((e) => e.rId === t);
		if (!o) return null;
		const i = (parseInt(t.replace(/\D+/g, ""), 10) || 0) + 1, a = void 0 !== o.alt ? ` descr="${Pr(o.alt)}" title="${Pr(o.alt)}"` : "", s = function(e) {
			let t = "";
			if (e.rotation) {
				const n = Math.round(e.rotation * se);
				0 !== n && (t += ` rot="${n}"`);
			}
			return e.flipH && (t += " flipH=\"1\""), e.flipV && (t += " flipV=\"1\""), t;
		}(o), l = function(e) {
			if (!e) return "";
			const t = (e) => e ? Math.round(e * ae) : 0, n = t(e.left), r = t(e.top), o = t(e.right), i = t(e.bottom);
			return 0 === n && 0 === r && 0 === o && 0 === i ? "" : `<a:srcRect l="${n}" t="${r}" r="${o}" b="${i}"/>`;
		}(o.crop), c = (u = o.border) ? `<a:ln${void 0 !== u.widthPt ? ` w="${Math.round(u.widthPt * oe)}"` : ""}><a:solidFill><a:srgbClr val="${Pr(u.color.replace(/^#/, ""))}"/></a:solidFill>${u.dash ? `<a:prstDash val="${u.dash}"/>` : ""}</a:ln>` : "";
		var u;
		const d = "tile" === o.fillMode ? "<a:tile/>" : "<a:stretch><a:fillRect/></a:stretch>", p = "linked" === o.kind ? `r:link="${t}"` : `r:embed="${t}"`, f = void 0 !== o.transparency && o.transparency > 0 ? `<a:alphaModFix amt="${Math.round((1 - Math.max(0, Math.min(1, o.transparency))) * ae)}"/>` : "", h = function(e) {
			if (!e) return "<a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom>";
			if (e.rawXml && !e.adjustments) return e.rawXml;
			const t = Object.entries(e.adjustments ?? {}).map(([e, t]) => `<a:gd name="${Pr(e)}" fmla="val ${Number.isFinite(t) ? t : 0}"/>`).join(""), n = t ? `<a:avLst>${t}</a:avLst>` : "<a:avLst/>";
			return `<a:prstGeom prst="${Pr(e.preset)}">${n}</a:prstGeom>`;
		}(o.cropShape);
		return `<w:r>${r}${function(e, t, n, r) {
			return vu({
				cx: e.cx,
				cy: e.cy,
				floating: e.floating,
				docPrId: t,
				docPrName: "Picture",
				altAttr: n,
				graphicXml: r,
				wrapPolygon: e.wrapPolygon
			});
		}(o, i, a, `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="Picture"${a}/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip ${p} xmlns:r="${Ar}">${f}</a:blip>${l}${d}</pic:blipFill><pic:spPr><a:xfrm${s}><a:off x="0" y="0"/><a:ext cx="${o.cx}" cy="${o.cy}"/></a:xfrm>${h}${c}</pic:spPr></pic:pic></a:graphicData></a:graphic>`)}</w:r>`;
	}
	const xu = "http://schemas.openxmlformats.org/drawingml/2006/chart", ku = ["50000001", "50000002"], Su = /* @__PURE__ */ new Set([
		"t",
		"b",
		"l",
		"r",
		"ctr"
	]), Nu = /* @__PURE__ */ new Set([
		"b",
		"tr",
		"l",
		"r",
		"t"
	]), Eu = /* @__PURE__ */ new Set([
		"marker",
		"line",
		"lineMarker",
		"smooth",
		"smoothMarker"
	]);
	function Iu(e) {
		return "pieChart" === e || "doughnutChart" === e;
	}
	function Tu(e) {
		const t = e?.trim();
		return t && t.length <= 128 ? t : void 0;
	}
	function Cu(e) {
		return "barChart" === e.kind && "bar" === e.direction ? "bar" : "col";
	}
	function $u(e) {
		switch (e.kind) {
			case "barChart": return [
				"clustered",
				"stacked",
				"percentStacked"
			].includes(e.grouping ?? "") ? e.grouping : "clustered";
			case "lineChart":
			case "areaChart": return [
				"standard",
				"stacked",
				"percentStacked"
			].includes(e.grouping ?? "") ? e.grouping : "standard";
			default: return;
		}
	}
	function Au(e) {
		return e.scatterStyle && Eu.has(e.scatterStyle) ? e.scatterStyle : "lineMarker";
	}
	function _u(e) {
		let t = e.count ?? 0;
		for (const n of e.points) Number.isInteger(n.index) && n.index >= 0 && (t = Math.max(t, n.index + 1));
		return t;
	}
	function Pu(e) {
		const t = [...e.points].filter((e) => Number.isInteger(e.index) && e.index >= 0 && "number" == typeof e.value && Number.isFinite(e.value)).sort((e, t) => e.index - t.index).map((e) => `<c:pt idx="${e.index}"><c:v>${function(e) {
			return !Number.isFinite(e) || Object.is(e, -0) ? "0" : String(e);
		}(e.value)}</c:v></c:pt>`).join("");
		return `<c:ptCount val="${_u(e)}"/>${t}`;
	}
	function Ru(e, t, n) {
		const r = [`<c:idx val="${Number.isInteger(e.index) && e.index >= 0 ? e.index : t}"/>`, `<c:order val="${Number.isInteger(e.order) && e.order >= 0 ? e.order : t}"/>`];
		if (void 0 !== e.name && r.push(`<c:tx><c:v>${Pr(e.name)}</c:v></c:tx>`), r.push(function(e) {
			return e.seriesColor && /^#[0-9A-Fa-f]{6}$/.test(e.seriesColor) ? "<c:spPr><a:solidFill><a:srgbClr val=\"" + e.seriesColor.slice(1).toUpperCase() + "\"/></a:solidFill></c:spPr>" : "";
		}(e)), "scatterChart" === n.kind) {
			const e = Au(n), t = "line" === e || "smooth" === e ? "none" : "circle";
			r.push(`<c:marker><c:symbol val="${t}"/></c:marker>`);
		}
		if ("linear" === e.trendline?.kind && "scatterChart" !== n.kind && r.push("<c:trendline><c:trendlineType val=\"linear\"/><c:dispRSqr val=\"0\"/><c:dispEq val=\"0\"/></c:trendline>"), "fixedVal" === e.errorBars?.kind && e.errorBars.value > 0 && Number.isFinite(e.errorBars.value) && "scatterChart" !== n.kind && r.push(`<c:errBars><c:errDir val="y"/><c:errBarType val="both"/><c:errValType val="fixedVal"/><c:noEndCap val="0"/><c:val val="${e.errorBars.value}"/></c:errBars>`), "scatterChart" === n.kind) {
			e.xValues && r.push(`<c:xVal><c:numLit>${Pu(e.xValues)}</c:numLit></c:xVal>`), r.push(`<c:yVal><c:numLit>${Pu(e.values)}</c:numLit></c:yVal>`);
			const t = Au(n);
			"smooth" !== t && "smoothMarker" !== t || r.push("<c:smooth val=\"1\"/>");
		} else e.categories && r.push(`<c:cat><c:strLit>${function(e) {
			const t = [...e.points].filter((e) => Number.isInteger(e.index) && e.index >= 0 && null !== e.value).sort((e, t) => e.index - t.index).map((e) => `<c:pt idx="${e.index}"><c:v>${Pr(e.value ?? "")}</c:v></c:pt>`).join("");
			return `<c:ptCount val="${_u(e)}"/>${t}`;
		}(e.categories)}</c:strLit></c:cat>`), r.push(`<c:val><c:numLit>${Pu(e.values)}</c:numLit></c:val>`);
		return `<c:ser>${r.join("")}</c:ser>`;
	}
	function Mu(e, t) {
		const n = e.series.map((t, n) => Ru(t, n, e)).join(""), r = function(e) {
			const t = e.style?.chartStyle;
			return t && /^\d+$/.test(t) ? `<c:chartStyle><c:val val="${t}"/></c:chartStyle>` : "";
		}(e), o = void 0 === e.varyColors ? "" : `<c:varyColors val="${e.varyColors ? "1" : "0"}"/>`, i = function(e) {
			const t = e.dataLabels;
			if (!t?.showValue) return "";
			const n = [], r = Tu(t.formatCode) ?? Tu(e.numberFormat);
			return r && n.push(`<c:numFmt formatCode="${Pr(r)}" sourceLinked="0"/>`), t.position && Su.has(t.position) && n.push(`<c:dLblPos val="${t.position}"/>`), n.push("<c:showLegendKey val=\"0\"/>", "<c:showVal val=\"1\"/>", "<c:showCatName val=\"0\"/>", "<c:showSerName val=\"0\"/>", "<c:showPercent val=\"0\"/>", "<c:showBubbleSize val=\"0\"/>"), `<c:dLbls>${n.join("")}</c:dLbls>`;
		}(e);
		switch (e.kind) {
			case "barChart": return `<c:barChart>${r}<c:barDir val="${Cu(e)}"/><c:grouping val="${$u(e)}"/>${o}${n}${i}<c:gapWidth val="150"/><c:axId val="${t[0]}"/><c:axId val="${t[1]}"/></c:barChart>`;
			case "lineChart": return `<c:lineChart>${r}<c:grouping val="${$u(e)}"/>${o}${n}${i}<c:marker val="1"/><c:axId val="${t[0]}"/><c:axId val="${t[1]}"/></c:lineChart>`;
			case "areaChart": return `<c:areaChart>${r}<c:grouping val="${$u(e)}"/>${o}${n}${i}<c:axId val="${t[0]}"/><c:axId val="${t[1]}"/></c:areaChart>`;
			case "bubbleChart": throw new Error("bubble-chart-is-not-authorable");
			case "stockChart": throw new Error("stock-chart-is-not-authorable");
			case "waterfallChart": throw new Error("waterfall-chart-is-not-authorable");
			case "funnelChart": throw new Error("funnel-chart-is-not-authorable");
			case "histogramChart": throw new Error("histogram-chart-is-not-authorable");
			case "paretoChart": throw new Error("pareto-chart-is-not-authorable");
			case "boxWhiskerChart": throw new Error("box-whisker-chart-is-not-authorable");
			case "radarChart": return `<c:radarChart>${r}<c:radarStyle val="${"filled" === e.radarStyle || "marker" === e.radarStyle ? e.radarStyle : "standard"}"/>${o}${n}${i}<c:axId val="${t[0]}"/><c:axId val="${t[1]}"/></c:radarChart>`;
			case "scatterChart": return `<c:scatterChart>${r}<c:scatterStyle val="${Au(e)}"/>${o}${n}${i}<c:axId val="${t[0]}"/><c:axId val="${t[1]}"/></c:scatterChart>`;
			case "pieChart": return `<c:pieChart>${r}${o}${n}${i}<c:firstSliceAng val="${Math.max(0, Math.min(360, Math.round(e.firstSliceAngle ?? 0)))}"/></c:pieChart>`;
			case "doughnutChart": return `<c:doughnutChart>${r}${o}${n}${i}<c:firstSliceAng val="${Math.max(0, Math.min(360, Math.round(e.firstSliceAngle ?? 0)))}"/><c:holeSize val="${Math.max(10, Math.min(90, Math.round(e.holeSize ?? 50)))}"/></c:doughnutChart>`;
		}
	}
	function Du(e) {
		const t = e.scale && function(e) {
			const { min: t, max: n, majorUnit: r, logBase: o } = e;
			if (void 0 !== o) {
				if (!Number.isFinite(o) || o < 2 || o > 1e3) return !1;
				if (void 0 !== t && t <= 0 || void 0 !== n && n <= 0) return !1;
				if (void 0 !== r) return !1;
			}
			for (const i of [
				t,
				n,
				r,
				o
			]) if (void 0 !== i && !Number.isFinite(i)) return !1;
			if (void 0 !== t && void 0 !== n && t >= n) return !1;
			if (void 0 !== r) {
				if (r <= 0) return !1;
				if (void 0 !== t && void 0 !== n && (n - t) / r > 1e3) return !1;
			}
			return !0;
		}(e.scale) ? e.scale : void 0;
		return `<c:valAx><c:axId val="${e.axId}"/><c:scaling>` + (void 0 !== t?.logBase ? `<c:logBase val="${t.logBase}"/>` : "") + "<c:orientation val=\"minMax\"/>" + (void 0 !== t?.max ? `<c:max val="${t.max}"/>` : "") + (void 0 !== t?.min ? `<c:min val="${t.min}"/>` : "") + `</c:scaling><c:delete val="${!1 !== e.visible ? "0" : "1"}"/><c:axPos val="${e.position}"/>` + (e.majorGridlines ? "<c:majorGridlines/>" : "") + (e.formatCode ? `<c:numFmt formatCode="${Pr(e.formatCode)}" sourceLinked="0"/>` : "") + `<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${e.crossAx}"/><c:crosses val="autoZero"/><c:crossBetween val="${e.crossBetween}"/>` + (void 0 !== t?.majorUnit ? `<c:majorUnit val="${t.majorUnit}"/>` : "") + (e.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1200"/><a:t>${Pr(e.title)}</a:t></a:r></a:p></c:rich></c:tx></c:title>` : "") + "</c:valAx>";
	}
	function Lu(e, t) {
		if (Iu(e.kind)) return "";
		const n = Tu(e.numberFormat), r = e.style?.axes?.category?.visible ?? !0, o = e.style?.axes?.value?.visible ?? !0, i = e.style?.axes?.category?.title, a = e.style?.axes?.value?.title, s = e.style?.gridlines?.visible ?? !0;
		if ("scatterChart" === e.kind) return Du({
			axId: t[0],
			crossAx: t[1],
			position: "b",
			crossBetween: "midCat",
			visible: o,
			title: a
		}) + Du({
			axId: t[1],
			crossAx: t[0],
			position: "l",
			formatCode: n,
			crossBetween: "midCat",
			majorGridlines: s,
			visible: o,
			title: a,
			scale: e.valueAxisScale
		});
		const l = "barChart" === e.kind && "bar" === Cu(e);
		return c = t[0], u = t[1], `<c:catAx><c:axId val="${c}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="${r ? "0" : "1"}"/><c:axPos val="${l ? "l" : "b"}"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${u}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/>` + ((d = i) ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1200"/><a:t>${Pr(d)}</a:t></a:r></a:p></c:rich></c:tx></c:title>` : "") + "</c:catAx>" + Du({
			axId: t[1],
			crossAx: t[0],
			position: l ? "b" : "l",
			formatCode: n,
			crossBetween: "between",
			majorGridlines: s,
			visible: o,
			title: a,
			scale: e.valueAxisScale
		});
		var c, u, d;
	}
	function Ou(e) {
		const t = function(e) {
			if (Iu(e.kind)) return ku;
			const t = e.axisIds.filter((e) => /^\d+$/.test(e) && Number(e) >= 0 && Number(e) <= 4294967295);
			return 2 === t.length && t[0] !== t[1] ? [t[0], t[1]] : ku;
		}(e), n = `<c:plotArea><c:layout/>${Mu(e, t)}${Lu(e, t)}</c:plotArea>`, r = e.style?.title?.visible ?? !0, o = e.style?.legend?.visible ?? !0, i = e.style?.areaFill, a = `<c:chart>${s = e.title, l = r, l && s ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1400" b="1"/><a:t>${Pr(s)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>` : "<c:autoTitleDeleted val=\"1\"/>"}${n}${function(e, t) {
			return t ? e && Nu.has(e) ? `<c:legend><c:legendPos val="${e}"/><c:overlay val="0"/></c:legend>` : "" : "<c:legend><c:delete val=\"1\"/></c:legend>";
		}(e.legendPosition, o)}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>`;
		var s, l;
		return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="${xu}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/>` + a + (i && /^#[0-9A-Fa-f]{6}$/.test(i) ? `<c:spPr><a:solidFill><a:srgbClr val="${i.slice(1).toUpperCase()}"/></a:solidFill></c:spPr>` : "") + "</c:chartSpace>";
	}
	function Fu(e, t, n, r, o, i) {
		const a = Math.round(t.width * re), s = Math.round(t.height * re), l = n.textBoxDocPrIds.get(e.id) ?? 1, c = t.name ?? "Text Box", u = void 0 !== t.alt ? ` descr="${Pr(t.alt)}" title="${Pr(t.alt)}"` : "", d = function(e, t, n, r, o, i) {
			const a = e.shape, s = Pr(a?.preset ?? "rect"), l = e.rotation ? Math.round(e.rotation * se) : 0, c = 0 !== l ? ` rot="${l}"` : "", u = a?.fill ? `<a:solidFill><a:srgbClr val="${Pr(a.fill.replace(/^#/, ""))}"/></a:solidFill>` : "";
			let d = "";
			(a?.borderColor || void 0 !== a?.borderWidthPt) && (d = `<a:ln${void 0 !== a?.borderWidthPt ? ` w="${Math.round(a.borderWidthPt * oe)}"` : ""}>${a?.borderColor ? `<a:solidFill><a:srgbClr val="${Pr(a.borderColor.replace(/^#/, ""))}"/></a:solidFill>` : ""}<a:miter lim="800000"/></a:ln>`);
			const p = e.body, f = ["rot=\"0\"", `vert="${Pr(p?.vert ?? "horz")}"`];
			f.push(`wrap="${Pr(p?.wrap ?? "square")}"`), void 0 !== p?.paddingLeft && f.push(`lIns="${Math.round(p.paddingLeft * re)}"`), void 0 !== p?.paddingTop && f.push(`tIns="${Math.round(p.paddingTop * re)}"`), void 0 !== p?.paddingRight && f.push(`rIns="${Math.round(p.paddingRight * re)}"`), void 0 !== p?.paddingBottom && f.push(`bIns="${Math.round(p.paddingBottom * re)}"`), f.push(`anchor="${Pr(p?.anchor ?? "t")}"`), f.push("anchorCtr=\"0\"");
			const h = p?.autoFit ? "<a:spAutoFit/>" : "", m = e.blocks.length > 0, g = m ? i(e.blocks, r, o) : "";
			return "<a:graphic xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\"><a:graphicData uri=\"http://schemas.microsoft.com/office/word/2010/wordprocessingShape\"><wps:wsp>" + (m ? "<wps:cNvSpPr txBox=\"1\"><a:spLocks noChangeArrowheads=\"1\"/></wps:cNvSpPr>" : "<wps:cNvSpPr/>") + `<wps:spPr bwMode="auto"><a:xfrm${c}><a:off x="0" y="0"/><a:ext cx="${t}" cy="${n}"/></a:xfrm><a:prstGeom prst="${s}"><a:avLst/></a:prstGeom>` + u + d + "</wps:spPr>" + (m ? `<wps:txbx><w:txbxContent>${g}</w:txbxContent></wps:txbx>` : "") + `<wps:bodyPr ${f.join(" ")}>${h}</wps:bodyPr></wps:wsp></a:graphicData></a:graphic>`;
		}(t, a, s, n, r, i);
		return `<w:r>${o}${vu({
			cx: a,
			cy: s,
			floating: t.floating,
			docPrId: l,
			docPrName: c,
			altAttr: u,
			graphicXml: d
		})}</w:r>`;
	}
	function Bu(e, t, n = "1") {
		let r;
		if ("DATE" === e.type) r = ` DATE \\@ "${e.dateFormat ?? "M/d/yyyy"}" `;
		else if ("REF" === e.type || "PAGEREF" === e.type) {
			const t = e.bookmark ?? "", n = /\s/.test(t) ? `"${t}"` : t;
			r = ` ${e.type} ${n} \\h `;
		} else {
			const t = "PAGE" === e.type ? " PAGE " : " NUMPAGES ", n = (o = e.format) ? function(e) {
				switch (e) {
					case "lowerRoman": return "roman";
					case "upperRoman": return "ROMAN";
					case "lowerLetter": return "alphabetic";
					case "upperLetter": return "ALPHABETIC";
					case "ordinal": return "Ordinal";
					default: return;
				}
			}($i[o]) : void 0;
			r = n ? ` ${t.trim()} \\* ${n} ` : t;
		}
		var o;
		return `<w:fldSimple w:instr="${Pr(r)}"><w:r>${t}<w:t xml:space="preserve">${Pr(n)}</w:t></w:r></w:fldSimple>`;
	}
	function Uu(e, t) {
		const n = (e.fieldLock ? " w:fldLock=\"true\"" : "") + (e.dirty ? " w:dirty=\"true\"" : ""), r = e.formField ? `>${function(e) {
			let t = Wi("name", e.name) + qi("enabled", e.enabled) + qi("calcOnExit", e.calcOnExit);
			if ("text" === e.control) {
				const n = e.textInput ?? {};
				t += `<w:textInput${n.format ? ` w:format="${Pr(n.format)}"` : ""}${n.type ? ` w:type="${Pr(n.type)}"` : ""}` + (void 0 !== n.maxLength ? ` w:maxLength="${n.maxLength}"` : "") + ">" + (void 0 !== n.default ? Wi("default", n.default) : "") + "</w:textInput>";
			} else if ("checkBox" === e.control) {
				const n = e.checkBox ?? {
					checked: !1,
					default: !1
				};
				t += "<w:checkBox" + (void 0 !== n.size ? ` w:size="${n.size}"` : "") + (n.sizeAuto ? " w:sizeAuto=\"true\"" : "") + ">" + qi("checked", n.checked) + qi("default", n.default) + "</w:checkBox>";
			} else {
				const n = e.ddList ?? { listEntries: [] };
				t += "<w:ddList>" + n.listEntries.map((e) => Wi("listEntry", e)).join("") + (void 0 !== n.defaultResult ? Wi("defaultResult", n.defaultResult) : "") + "</w:ddList>";
			}
			return void 0 !== e.helpText && (t += Wi("helpText", e.helpText)), void 0 !== e.statusText && (t += Wi("statusText", e.statusText)), void 0 !== e.entryMacro && (t += `<w:entryMacro>${Pr(e.entryMacro)}</w:entryMacro>`), void 0 !== e.exitMacro && (t += `<w:exitMacro>${Pr(e.exitMacro)}</w:exitMacro>`), `<w:ffData>${t}</w:ffData>`;
		}(e.formField)}</w:fldChar>` : "/>";
		return `<w:r>${t}<w:fldChar w:fldCharType="${e.kind}"${n}${r}</w:r>`;
	}
	const zu = {
		footnote: "FootnoteReference",
		endnote: "EndnoteReference"
	};
	function ju(e) {
		return `<w:r><w:rPr><w:rStyle w:val="${zu[e]}"/><w:vertAlign w:val="superscript"/></w:rPr><w:${e}Ref/></w:r>`;
	}
	function Hu(e, t, n, r) {
		if (!t) return null;
		const o = ("footnote" === e ? r.footnoteIdMap : r.endnoteIdMap)?.get(t.noteId);
		if (void 0 === o) return null;
		const i = {
			...n ?? {},
			styleId: zu[e],
			superscript: !0
		}, a = t.customMark ? " w:customMarkFollows=\"1\"" : "", s = t.customMark ? `<w:t xml:space="preserve">${Pr(t.customMark)}</w:t>` : "";
		return `<w:r>${fu(i)}<w:${e}Reference${a} w:id="${o}"/>${s}</w:r>`;
	}
	function qu(e, t) {
		return void 0 === t ? "" : ` m:${e}="${Pr(String(t))}"`;
	}
	function Wu(e, t, n) {
		const r = `${t}${n ?? ""}`;
		return r ? `<m:${e}>${r}</m:${e}>` : "";
	}
	function Xu(e, t) {
		return void 0 === t ? "" : `<m:${e}${qu("val", t ? "1" : "0")}/>`;
	}
	function Vu(e, t) {
		return void 0 === t ? "" : `<m:${e}${qu("val", t)}/>`;
	}
	function Gu(e) {
		return e.map(Ju).join("");
	}
	const Zu = {
		roman: "roman",
		script: "script",
		fraktur: "fraktur",
		doubleStruck: "double-struck",
		sansSerif: "sans-serif",
		monospace: "monospace"
	};
	function Yu(e, t) {
		return e && t ? "sSubSup" : e ? "sSub" : "sSup";
	}
	function Ju(e) {
		switch (e.kind) {
			case "text": return function(e) {
				const t = e.style, n = t?.bold && t?.italic ? "bi" : t?.bold ? "b" : t?.italic ? "i" : void 0, r = t?.script ? Vu("scr", Zu[t.script]) : Vu("sty", n);
				return `<m:r>${Wu("rPr", `${t?.normalText ? "<m:nor/>" : ""}${r}`, e.unknownPr)}<m:t xml:space="preserve">${Pr(e.value)}</m:t></m:r>`;
			}(e);
			case "fraction": {
				const t = "skew" === e.fractionType ? "skw" : "linear" === e.fractionType ? "lin" : "noBar" === e.fractionType || !1 === e.bar ? "noBar" : "bar" === e.fractionType ? "bar" : void 0;
				return `<m:f>${Wu("fPr", Vu("type", void 0 === e.fractionType && !1 === e.bar ? "noBar" : t), e.unknownPr)}<m:num>${Gu(e.numerator)}</m:num><m:den>${Gu(e.denominator)}</m:den></m:f>`;
			}
			case "radical": {
				const t = e.degree ?? [];
				return `<m:rad>${Wu("radPr", Xu("degHide", !e.degree || e.hideDegree), e.unknownPr)}<m:deg>${Gu(t)}</m:deg><m:e>${Gu(e.radicand)}</m:e></m:rad>`;
			}
			case "script": {
				const t = Boolean(e.subscript || e.superscript);
				if (!t && !e.preSubscript && !e.preSuperscript) return Gu(e.base);
				const n = t ? `<m:${Yu(e.subscript, e.superscript)}><m:e>${Gu(e.base)}</m:e>${e.subscript ? `<m:sub>${Gu(e.subscript)}</m:sub>` : ""}${e.superscript ? `<m:sup>${Gu(e.superscript)}</m:sup>` : ""}</m:${Yu(e.subscript, e.superscript)}>` : Gu(e.base);
				return e.preSubscript || e.preSuperscript ? `<m:sPre>${Wu("sPrePr", "", e.unknownPr)}${e.preSubscript ? `<m:sub>${Gu(e.preSubscript)}</m:sub>` : ""}${e.preSuperscript ? `<m:sup>${Gu(e.preSuperscript)}</m:sup>` : ""}<m:e>${n}</m:e></m:sPre>` : n;
			}
			case "delimiter": return `<m:d>${Wu("dPr", `${Vu("begChr", e.begin)}${Vu("sepChr", e.separator)}${Vu("endChr", e.end)}${Xu("grow", void 0 === e.grow ? void 0 : e.grow)}`, e.unknownPr)}${e.children.map((e) => `<m:e>${Gu(e)}</m:e>`).join("")}</m:d>`;
			case "accent": return e.groupChr ? `<m:groupChr>${Wu("groupChrPr", `${Vu("chr", e.accent)}${Vu("pos", e.position)}`, e.unknownPr)}<m:e>${Gu(e.children)}</m:e></m:groupChr>` : `<m:acc>${Wu("accPr", Vu("chr", e.accent), e.unknownPr)}<m:e>${Gu(e.children)}</m:e></m:acc>`;
			case "bar": return `<m:bar>${Wu("barPr", Vu("pos", "bottom" === e.position ? "bot" : "top"), e.unknownPr)}<m:e>${Gu(e.children)}</m:e></m:bar>`;
			case "nary": return `<m:nary>${Wu("naryPr", `${Vu("chr", e.operator)}${Vu("limLoc", e.limitLocation)}${Xu("grow", void 0 === e.grow ? void 0 : e.grow)}${Xu("subHide", e.hideSubscript)}${Xu("supHide", e.hideSuperscript)}`, e.unknownPr)}${e.subscript ? `<m:sub>${Gu(e.subscript)}</m:sub>` : ""}${e.superscript ? `<m:sup>${Gu(e.superscript)}</m:sup>` : ""}<m:e>${Gu(e.children)}</m:e></m:nary>`;
			case "limit": return "low" === e.operator ? `<m:limLow><m:e>${Gu(e.base)}</m:e><m:lim>${Gu(e.limit)}</m:lim></m:limLow>` : `<m:limUpp><m:e>${Gu(e.base)}</m:e><m:lim>${Gu(e.limit)}</m:lim></m:limUpp>`;
			case "matrix": return `<m:m>${Wu("mPr", "", e.unknownPr)}${e.rows.map((e) => `<m:mr>${e.map((e) => `<m:e>${Gu(e)}</m:e>`).join("")}</m:mr>`).join("")}</m:m>`;
			case "equationArray": {
				const t = e.rows.map((t, n) => {
					const r = e.columnStarts?.[n] ?? [], o = [];
					return t.forEach((e, t) => {
						r.includes(t) && o.push("<m:r><m:t xml:space=\"preserve\">&amp;</m:t></m:r>"), o.push(Gu([e]));
					}), e.numbered && n === e.rows.length - 1 && o.push("<m:r><m:t xml:space=\"preserve\">#</m:t></m:r>"), `<m:e>${o.join("")}</m:e>`;
				}).join("");
				return `<m:eqArr>${Wu("eqArrPr", `${Xu("maxDist", e.justify)}${void 0 !== e.maxDistance ? Vu("rSp", e.maxDistance) : ""}`, e.unknownPr)}${t}</m:eqArr>`;
			}
			case "box":
				if (e.hidden) return `<m:phant>${Wu("phantPr", `${Xu("show", e.showPhantom)}${Xu("zeroWid", e.phantomZero?.width)}${Xu("zeroAsc", e.phantomZero?.ascent)}${Xu("zeroDesc", e.phantomZero?.descent)}`, e.unknownPr)}<m:e>${Gu(e.children)}</m:e></m:phant>`;
				if (e.border) {
					const t = e.borderSides, n = e.borderStrike;
					return `<m:borderBox>${Wu("borderBoxPr", `${Xu("hideTop", !1 === t?.top)}${Xu("hideBot", !1 === t?.bottom)}${Xu("hideLeft", !1 === t?.left)}${Xu("hideRight", !1 === t?.right)}${Xu("strikeH", n?.horizontal)}${Xu("strikeV", n?.vertical)}${Xu("strikeBLTR", n?.diagonalUp)}${Xu("strikeTLBR", n?.diagonalDown)}`, e.unknownPr)}<m:e>${Gu(e.children)}</m:e></m:borderBox>`;
				}
				return `<m:box><m:e>${Gu(e.children)}</m:e></m:box>`;
			case "group": return Gu(e.children);
			case "raw": return e.xml;
		}
	}
	const Qu = "http://schemas.openxmlformats.org/markup-compatibility/2006", Ku = /* @__PURE__ */ new Set([
		"t",
		"tab",
		"br",
		"cr",
		"noBreakHyphen",
		"softHyphen"
	]), ed = /* @__PURE__ */ new Set([
		...Ku,
		"drawing",
		"pict",
		"sym",
		"fldChar",
		"instrText",
		"footnoteReference",
		"endnoteReference",
		"separator",
		"continuationSeparator"
	]), td = /* @__PURE__ */ new Set([
		"rStyle",
		"rFonts",
		"b",
		"bCs",
		"i",
		"iCs",
		"caps",
		"smallCaps",
		"strike",
		"dstrike",
		"outline",
		"shadow",
		"emboss",
		"imprint",
		"noProof",
		"snapToGrid",
		"vanish",
		"webHidden",
		"color",
		"spacing",
		"w",
		"kern",
		"position",
		"sz",
		"szCs",
		"highlight",
		"u",
		"effect",
		"bdr",
		"shd",
		"fitText",
		"vertAlign",
		"rtl",
		"cs",
		"em",
		"lang",
		"eastAsianLayout",
		"specVanish",
		"oMath"
	]), nd = /* @__PURE__ */ new Set([
		"ligatures",
		"numSpacing",
		"numForm",
		"stylisticSets",
		"cntxtAlts",
		"textFill",
		"textOutline",
		"shadow",
		"glow",
		"reflection",
		"scene3d",
		"props3d"
	]);
	function rd(e) {
		return /\br:(?:id|embed|link)\s*=/.test(e);
	}
	function od(e) {
		const t = [];
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			r?.nodeType === r.ELEMENT_NODE && t.push(r);
		}
		return t;
	}
	function id(e) {
		return e.localName ?? e.tagName;
	}
	function ad(e, t, n) {
		return od(e).find((e) => e.namespaceURI === t && id(e) === n);
	}
	function sd(e) {
		return `${e.namespaceURI ?? ""}\0${id(e)}`;
	}
	function ld(e) {
		const t = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
		return t && "r" === id(t) ? t : void 0;
	}
	function cd(e) {
		const t = new b.DOMParser().parseFromString(`<oasis:root xmlns:oasis="urn:oasis:docx" xmlns:w="${Cr}" xmlns:w14="${_r}" xmlns:r="${Ar}" xmlns:mc="${Qu}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">${e}</oasis:root>`, "application/xml").documentElement;
		if (!t) return;
		const n = od(t);
		return 1 === n.length && "r" === id(n[0]) ? n[0] : void 0;
	}
	function ud(e) {
		return "http://www.w3.org/2000/xmlns/" === e.namespaceURI || "xmlns" === e.prefix || "xmlns" === e.name;
	}
	function dd(e) {
		for (let t = 0; t < e.attributes.length; t += 1) {
			const n = e.attributes[t];
			if (n && !ud(n) && "http://schemas.openxmlformats.org/officeDocument/2006/relationships" !== n.namespaceURI) return !0;
		}
		return !1;
	}
	function pd(e) {
		const t = id(e);
		return "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI ? td.has(t) : "http://schemas.microsoft.com/office/word/2010/wordml" === e.namespaceURI ? nd.has(t) : e.namespaceURI === Qu && "AlternateContent" === t;
	}
	function fd(e, t) {
		const n = ad(e, Cr, "rPr");
		if (!n) return;
		const r = od(n), o = ad(t, Cr, "rPr"), i = o ? od(o) : [], a = new Set(i.map(sd)), s = r.filter((e) => !pd(e) && !a.has(sd(e)));
		if (0 === s.length) return;
		const l = function(e) {
			const t = ad(e, Cr, "rPr");
			if (t) return t;
			const n = e.ownerDocument.createElementNS(Cr, "w:rPr");
			return e.insertBefore(n, e.firstChild), n;
		}(t);
		for (const c of s) {
			const e = r.indexOf(c), t = r.slice(e + 1).find((e) => a.has(sd(e))), n = t ? od(l).find((e) => sd(e) === sd(t)) ?? null : null;
			l.insertBefore(c.cloneNode(!0), n);
		}
	}
	function hd(e) {
		const t = id(e);
		return e.namespaceURI === Qu && "AlternateContent" === t ? function(e) {
			const t = (e) => od(e).some((e) => {
				const n = id(e);
				return !("http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== e.namespaceURI || !ed.has(n)) || t(e);
			});
			return t(e);
		}(e) : "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && ("rPr" === t || ed.has(t));
	}
	function md(e) {
		const t = Xa(e);
		if (t && !rd(t.xml) && (n = t.xml, !Da.test(n))) {
			var n;
			if (t.semanticSignature === Ha(e)) return t.xml;
			if (t.structureSignature === qa(e)) return function(e, t) {
				if ("text" !== e.kind) return;
				const n = ld(t);
				if (!n) return;
				const r = od(n), o = r.filter((e) => "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && Ku.has(id(e))), i = o[0] ?? r.find((e) => !("http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && "rPr" === id(e))) ?? null, a = cd(`<w:r>${mu(e.text)}</w:r>`);
				if (!a) return;
				const s = od(a);
				for (const l of s) n.insertBefore(l.cloneNode(!0), i);
				for (const l of o) n.removeChild(l);
				return new b.XMLSerializer().serializeToString(n);
			}(e, t.xml);
		}
	}
	function gd(e, t) {
		const n = Xa(e);
		if (!n || rd(n.xml)) return t;
		const r = ld(n.xml);
		if (!r || !function(e) {
			if (dd(e)) return !0;
			const t = ad(e, Cr, "rPr");
			return !(!t || !dd(t) && !od(t).some((e) => !pd(e))) || od(e).some((e) => !hd(e));
		}(r)) return t;
		const o = cd(t);
		return o ? (function(e, t) {
			for (let n = 0; n < e.attributes.length; n += 1) {
				const r = e.attributes[n];
				if (!r || "http://schemas.openxmlformats.org/officeDocument/2006/relationships" === r.namespaceURI) continue;
				const o = r.localName ?? r.name;
				(r.namespaceURI ? t.hasAttributeNS(r.namespaceURI, o) : t.hasAttribute(r.name)) || (r.namespaceURI ? t.setAttributeNS(r.namespaceURI, r.name, r.value) : t.setAttribute(r.name, r.value));
			}
		}(r, o), fd(r, o), function(e, t) {
			const n = od(e), r = od(t), o = new Set(r.map(sd)), i = n.filter((e) => !hd(e) && !o.has(sd(e)));
			for (const a of i) {
				const e = n.indexOf(a), r = n.slice(e + 1).find((e) => hd(e)), o = r ? od(t).find((e) => sd(e) === sd(r)) ?? null : null;
				t.insertBefore(a.cloneNode(!0), o);
			}
		}(r, o), new b.XMLSerializer().serializeToString(o)) : t;
	}
	function wd(e, t, n, r, o) {
		if (e.revisionRangeMarker) return function(e) {
			const t = `move${"from" === e.move ? "From" : "To"}Range${"start" === e.edge ? "Start" : "End"}`, n = [`w:id="${Zc(e.id)}"`];
			return void 0 !== e.displacedByCustomXml && n.push(`w:displacedByCustomXml="${Pr(e.displacedByCustomXml)}"`), "start" === e.edge && (void 0 !== e.name && n.push(`w:name="${Pr(e.name)}"`), void 0 !== e.author && n.push(`w:author="${Pr(e.author)}"`), void 0 !== e.date && Number.isFinite(e.date) && n.push(`w:date="${new Date(e.date).toISOString()}"`), void 0 !== e.columnFirst && n.push(`w:colFirst="${Math.trunc(e.columnFirst)}"`), void 0 !== e.columnLast && n.push(`w:colLast="${Math.trunc(e.columnLast)}"`)), `<w:${t} ${n.join(" ")}/>`;
		}(e.revisionRangeMarker);
		if (e.__isFootnoteRefMarker) return ju("footnote");
		if (e.__isEndnoteRefMarker) return ju("endnote");
		if ("opaque" === e.kind) {
			const n = t.authorizedOpaqueFragments?.get(e.opaque.fragmentXml);
			if (!n || "￼" !== e.text || n.signature !== e.opaque.signature || n.kind !== e.opaque.objectKind || JSON.stringify(n.relationshipIds) !== JSON.stringify(e.opaque.relationshipIds)) throw new Error("Opaque DOCX objects require source-backed export with an unchanged, authorized source fragment.");
			return `<w:r>${fu(e.styles)}${e.opaque.fragmentXml}</w:r>`;
		}
		const i = md(e);
		if (i) return i;
		const a = function(e, t, n) {
			const r = Me(e.styles, t, n), o = {
				styleId: e.styles?.styleId,
				bold: r.bold,
				italic: r.italic,
				underline: r.underline,
				underlineStyle: r.underlineStyle,
				underlineColor: r.underlineColor,
				strike: r.strike,
				doubleStrike: r.doubleStrike,
				superscript: r.superscript,
				subscript: r.subscript,
				smallCaps: r.smallCaps,
				allCaps: r.allCaps,
				hidden: r.hidden,
				noProof: r.noProof,
				webHidden: r.webHidden,
				specVanish: r.specVanish,
				rtl: r.rtl,
				complexScript: r.complexScript,
				snapToGrid: r.snapToGrid,
				fitText: r.fitText,
				emphasisMark: r.emphasisMark,
				textBorder: r.textBorder,
				outline: r.outline,
				shadow: r.shadow,
				emboss: r.emboss,
				imprint: r.imprint,
				textEffect: r.textEffect,
				characterScale: r.characterScale,
				characterSpacing: r.characterSpacing,
				baselineShift: r.baselineShift,
				kerningThreshold: r.kerningThreshold,
				ligatures: r.ligatures,
				numberSpacing: r.numberSpacing,
				numberForm: r.numberForm,
				stylisticSet: r.stylisticSet,
				contextualAlternates: r.contextualAlternates,
				fontFamily: r.fontFamily,
				fontSize: r.fontSize,
				color: r.color,
				textFill: r.textFill,
				textOutline: r.textOutline,
				textShadow: r.textShadow,
				glow: r.glow,
				reflection: r.reflection,
				scene3dXml: r.scene3dXml,
				props3dXml: r.props3dXml,
				highlight: r.highlight,
				shading: r.shading,
				language: r.language,
				propertyRevision: e.styles?.propertyRevision
			}, i = Me(e.styles?.styleId ? { styleId: e.styles.styleId } : void 0, t, n);
			for (const a of Object.keys(o)) ("styleId" !== a && e.styles?.styleId && "character" === n?.[e.styles.styleId]?.type && void 0 === e.styles[a] && o[a] === i[a] || !1 === o[a] && !1 !== e.styles?.[a] && !0 !== i[a]) && delete o[a];
			return e.styles?.link && (o.link = e.styles.link), o;
		}(e, n, r), s = () => fu(a), l = () => `<w:r>${s()}${mu(e.text)}</w:r>`;
		return gd(e, function(e, t) {
			switch (e.kind) {
				case "opaque": return t.opaque(e);
				case "footnoteReference": return t.footnoteReference(e);
				case "endnoteReference": return t.endnoteReference(e);
				case "fieldChar": return t.fieldChar(e);
				case "fieldInstruction": return t.fieldInstruction(e);
				case "field": return t.field(e);
				case "textBox": return t.textBox(e);
				case "nativeChart": return t.nativeChart(e);
				case "nativeSmartArt": return t.nativeSmartArt(e);
				case "image": return t.image(e);
				case "sym": return t.sym(e);
				case "math": return t.math ? t.math(e) : t.text(e);
				case "text": return t.text(e);
				default: return fe(e, "run kind");
			}
		}(e, {
			footnoteReference: (e) => function(e, t, n) {
				const r = he(e);
				return Hu("footnote", r ? {
					noteId: r.footnoteId,
					customMark: r.customMark
				} : void 0, t, n);
			}(e, a, t) ?? l(),
			endnoteReference: (e) => function(e, t, n) {
				const r = me(e);
				return Hu("endnote", r ? {
					noteId: r.endnoteId,
					customMark: r.customMark
				} : void 0, t, n);
			}(e, a, t) ?? l(),
			fieldChar: (e) => Uu(e.fieldChar, s()),
			fieldInstruction: (e) => {
				return t = e.fieldInstruction, `<w:r>${s()}<w:instrText xml:space="preserve">${Pr(t)}</w:instrText></w:r>`;
				var t;
			},
			field: (e) => Bu(e.field, s(), e.text),
			textBox: (e) => Fu(e, e.textBox, t, r, s(), o),
			nativeChart: (e) => {
				const n = t.chartMap.get(e.id);
				if (n) {
					const r = function(e, t, n, r) {
						const o = n.charts.find((e) => e.rId === t);
						if (!o || o.runId !== e) return null;
						const i = `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="${xu}" xmlns:r="${Ar}" r:id="${t}"/></a:graphicData></a:graphic>`;
						return `<w:r>${r}${vu({
							cx: o.cx,
							cy: o.cy,
							floating: o.floating,
							docPrId: o.docPrId,
							docPrName: "Chart",
							altAttr: "",
							graphicXml: i
						})}</w:r>`;
					}(e.id, n, t, s());
					if (null !== r) return r;
				}
				return l();
			},
			nativeSmartArt: (e) => function(e, t, n) {
				const r = t.smartArts.find((t) => t.runId === e);
				if (!r) throw new Error("Missing native SmartArt export context");
				const o = r.parts.filter((e) => "drawing" !== e.attribute).map((e) => ` r:${e.attribute}="${e.rId}"`).join(""), i = `<a:graphic xmlns:a="${Ho}"><a:graphicData uri="${jo}"><dgm:relIds xmlns:dgm="${jo}" xmlns:r="${Ar}"${o}/></a:graphicData></a:graphic>`;
				return `<w:r>${n}${vu({
					cx: r.cx,
					cy: r.cy,
					floating: void 0,
					docPrId: r.docPrId,
					docPrName: "SmartArt",
					altAttr: "",
					graphicXml: i
				})}</w:r>`;
			}(e.id, t, s()),
			image: (e) => {
				const n = t.imageMap.get(e.id);
				if (n) {
					const r = yu(e.id, n, t, s());
					if (null !== r) return r;
				}
				return l();
			},
			sym: (e) => `<w:r>${s()}<w:sym w:font="${Pr(e.sym.font)}" w:char="${e.sym.char}"/></w:r>`,
			math: (e) => function(e) {
				const t = `<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">${Gu(e.children)}</m:oMath>`;
				return e.display ? `<m:oMathPara>${e.displayAlignment ? `<m:oMathParaPr><m:jc${qu("val", e.displayAlignment)}/></m:oMathParaPr>` : ""}${t}</m:oMathPara>` : t;
			}(e.math),
			opaque: () => {
				throw new Error("Unexpected opaque serializer dispatch");
			},
			text: () => l()
		}));
	}
	function bd(e, t, n, r, o) {
		let i = wd(e, t, n, r, o);
		if (e.revisionRangeMarker) return i;
		"delete" === e.revision?.type && (i = Gc(i));
		const a = e.styles?.link, s = a ? function(e, t, n) {
			if (t.startsWith("#")) return `<w:hyperlink w:anchor="${Pr(t.slice(1))}">${e}</w:hyperlink>`;
			const r = n.hyperlinkMap.get(t);
			return r ? `<w:hyperlink r:id="${r}">${e}</w:hyperlink>` : e;
		}(i, a, t) : i;
		return e.revision ? function(e, t) {
			const n = Yc(t), r = function(e) {
				return "from" === e.move ? "moveFrom" : "to" === e.move ? "moveTo" : "delete" === e.type ? "del" : "ins";
			}(t);
			return `<w:${r} ${n}>${e}</w:${r}>`;
		}(s, e.revision) : s;
	}
	const vd = {
		w14: "http://schemas.microsoft.com/office/word/2010/wordml",
		w15: "http://schemas.microsoft.com/office/word/2012/wordml",
		w16cid: "http://schemas.microsoft.com/office/word/2016/wordml/cid",
		w16cex: "http://schemas.microsoft.com/office/word/2018/wordml/cex",
		w16sdtdh: "http://schemas.microsoft.com/office/word/2020/wordml/sdtdatahash",
		wp14: "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing"
	};
	function yd(e) {
		const t = [];
		if (void 0 !== e.uri && t.push(`w:uri="${Pr(e.uri)}"`), void 0 !== e.element && t.push(`w:element="${Pr(e.element)}"`), e.unknownAttributesXml) {
			t.push(e.unknownAttributesXml);
			for (const [n, r] of Object.entries(vd)) e.unknownAttributesXml.includes(`${n}:`) && !t.some((e) => e.startsWith(`xmlns:${n}=`)) && t.push(`xmlns:${n}="${r}"`);
		}
		return `<w:customXml${t.length > 0 ? ` ${t.join(" ")}` : ""}>${e.customXmlPrXml ? `<w:customXmlPr>${e.customXmlPrXml}</w:customXmlPr>` : ""}`;
	}
	const xd = "</w:customXml>";
	function kd(e, t) {
		let n = "", r = 0;
		for (; r < e.length;) {
			const o = e[r], i = o.customXmlWrappers?.[0];
			if (i) {
				const o = [];
				let a = r;
				for (; a < e.length && e[a].customXmlWrappers?.[0]?.groupId === i.groupId;) {
					const t = e[a], n = t.customXmlWrappers.slice(1);
					o.push({
						...t,
						customXmlWrappers: n.length > 0 ? n : void 0
					}), a += 1;
				}
				n += yd(i) + kd(o, t) + xd, r = a;
				continue;
			}
			const a = o.sdtWrappers?.[0];
			if (!a) {
				n += t(o), r += 1;
				continue;
			}
			const s = [];
			let l = r;
			for (; l < e.length && e[l].sdtWrappers?.[0]?.groupId === a.groupId;) {
				const t = e[l], n = t.sdtWrappers.slice(1);
				s.push({
					...t,
					sdtWrappers: n.length > 0 ? n : void 0
				}), l += 1;
			}
			const c = kd(s, t);
			n += `<w:sdt>${fc(a.sdtPr)}${a.sdtEndPrXml ?? ""}<w:sdtContent>${c}</w:sdtContent></w:sdt>`, r = l;
		}
		return n;
	}
	const Sd = /* @__PURE__ */ new Set([
		"pStyle",
		"keepNext",
		"keepLines",
		"pageBreakBefore",
		"framePr",
		"widowControl",
		"numPr",
		"suppressLineNumbers",
		"pBdr",
		"shd",
		"tabs",
		"suppressAutoHyphens",
		"kinsoku",
		"wordWrap",
		"overflowPunct",
		"topLinePunct",
		"autoSpaceDE",
		"autoSpaceDN",
		"bidi",
		"adjustRightInd",
		"snapToGrid",
		"spacing",
		"ind",
		"contextualSpacing",
		"mirrorIndents",
		"suppressOverlap",
		"jc",
		"textDirection",
		"textAlignment",
		"textboxTightWrap",
		"outlineLvl",
		"divId",
		"cnfStyle",
		"rPr",
		"sectPr",
		"pPrChange"
	]);
	function Nd(e) {
		return /\br:(?:id|embed|link)\s*=/.test(e);
	}
	function Ed(e) {
		const t = [];
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			r?.nodeType === r.ELEMENT_NODE && t.push(r);
		}
		return t;
	}
	function Id(e) {
		return e.localName ?? e.tagName;
	}
	function Td(e) {
		return `${e.namespaceURI ?? ""}\0${Id(e)}`;
	}
	function Cd(e, t) {
		if (!e || Nd(e)) return t;
		const n = function(e) {
			const t = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
			return "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === t?.namespaceURI && "pPr" === Id(t) ? t : void 0;
		}(e), r = function(e) {
			if (e) {
				const t = new b.DOMParser().parseFromString(`<oasis:root xmlns:oasis="urn:oasis:docx" xmlns:w="${Cr}">${e}</oasis:root>`, "application/xml").documentElement, n = t ? Ed(t) : [];
				if (1 === n.length && "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === n[0].namespaceURI && "pPr" === Id(n[0])) return n[0];
			}
			return new b.DOMParser().parseFromString(`<w:pPr xmlns:w="${Cr}"/>`, "application/xml").documentElement;
		}(t);
		if (!n || !r) return t;
		(function(e, t) {
			for (let n = 0; n < e.attributes.length; n += 1) {
				const r = e.attributes[n];
				if (!r || "http://schemas.openxmlformats.org/officeDocument/2006/relationships" === r.namespaceURI) continue;
				const o = r.localName ?? r.name;
				(r.namespaceURI ? t.hasAttributeNS(r.namespaceURI, o) : t.hasAttribute(r.name)) || (r.namespaceURI ? t.setAttributeNS(r.namespaceURI, r.name, r.value) : t.setAttribute(r.name, r.value));
			}
		})(n, r);
		const o = Ed(n), i = Ed(r), a = /* @__PURE__ */ new Map();
		for (const u of i) {
			const e = Td(u), t = a.get(e) ?? [];
			t.push(u), a.set(e, t);
		}
		const s = /* @__PURE__ */ new Map();
		for (const u of o) {
			const e = Td(u), t = s.get(e) ?? 0;
			s.set(e, t + 1);
			const n = a.get(e)?.[t];
			n && kc(u, n);
		}
		const l = new Set(i.map(Td)), c = o.filter((e) => {
			return !(t = e, "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === t.namespaceURI && Sd.has(Id(t)) || l.has(Td(e)));
			var t;
		});
		for (const u of c) {
			const e = o.indexOf(u), t = o.slice(e + 1).find((e) => l.has(Td(e))), n = t ? Ed(r).find((e) => Td(e) === Td(t)) ?? null : null;
			r.insertBefore(u.cloneNode(!0), n);
		}
		return t || 1 !== r.attributes.length || 0 !== Ed(r).length ? new b.XMLSerializer().serializeToString(r) : "";
	}
	const $d = /* @__PURE__ */ new Set([
		"pPr",
		"r",
		"hyperlink",
		"fldSimple",
		"bookmarkStart",
		"bookmarkEnd",
		"commentRangeStart",
		"commentRangeEnd"
	]);
	function Ad(e) {
		const t = [];
		for (let n = 0; n < e.childNodes.length; n += 1) {
			const r = e.childNodes[n];
			r?.nodeType === r.ELEMENT_NODE && t.push(r);
		}
		return t;
	}
	function _d(e) {
		return e.localName ?? e.tagName;
	}
	function Pd(e, t) {
		const n = new b.DOMParser().parseFromString(`<oasis:root xmlns:oasis="urn:oasis:docx" xmlns:w="${Cr}" xmlns:w14="${_r}" xmlns:r="${Ar}" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">${e}</oasis:root>`, "application/xml").documentElement;
		if (!n) return;
		const r = Ad(n);
		return 1 === r.length && "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === r[0].namespaceURI && _d(r[0]) === t ? r[0] : void 0;
	}
	function Rd(e) {
		return "http://www.w3.org/2000/xmlns/" === e.namespaceURI || "xmlns" === e.prefix || "xmlns" === e.name;
	}
	function Md(e, t) {
		const n = (r = "pPr", Ad(e).find((e) => "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === e.namespaceURI && _d(e) === r));
		var r;
		if (!t) return n && e.removeChild(n), !0;
		const o = Pd(t, "pPr");
		if (!o) return !1;
		const i = o.cloneNode(!0);
		return n ? e.replaceChild(i, n) : e.insertBefore(i, e.firstChild), !0;
	}
	function Dd(e, t, n, r) {
		const o = Za(e)?.xml;
		if (!o || r.hasOverrides || r.hasBoundaryTokens || e.dropCap || /\br:(?:id|embed|link)\s*=/.test(o)) return;
		const i = function(e) {
			const t = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
			return "http://schemas.openxmlformats.org/wordprocessingml/2006/main" === t?.namespaceURI && "p" === _d(t) ? t : void 0;
		}(o);
		if (!i || !function(e) {
			for (let t = 0; t < e.attributes.length; t += 1) {
				const n = e.attributes[t];
				if (n && !Rd(n) && "http://schemas.openxmlformats.org/officeDocument/2006/relationships" !== n.namespaceURI) return !0;
			}
			return Ad(e).some((e) => {
				const t = _d(e);
				return "http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== e.namespaceURI || !$d.has(t);
			});
		}(i)) return;
		const a = function(e) {
			const t = [], n = (e) => {
				for (const r of Ad(e)) {
					const e = _d(r);
					"http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== r.namespaceURI || "r" !== e ? ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== r.namespaceURI || "pPr" !== e && "p" !== e && "tbl" !== e && "txbxContent" !== e) && n(r) : t.push(r);
				}
			};
			return n(e), t;
		}(i);
		if (a.length !== n.length) return;
		const s = n.map((e) => Pd(e, "r"));
		if (!s.some((e) => !e) && Md(i, t)) {
			for (let e = 0; e < a.length; e += 1) a[e].parentNode?.replaceChild(s[e].cloneNode(!0), a[e]);
			return new b.XMLSerializer().serializeToString(i);
		}
	}
	function Ld(e, t) {
		return e.rows.some((e) => e.cells.some((e) => e.blocks.some((e) => function(e, t) {
			switch (e.type) {
				case "paragraph": return Boolean(t.bookmarkEventsByParagraph?.has(e.id) || t.commentEventsByParagraph?.has(e.id));
				case "table": return Ld(e, t);
				default: return fe(e, "block");
			}
		}(e, t))));
	}
	function Od(e, t, n) {
		switch (e.type) {
			case "paragraph": return Bd(e, t, n);
			case "table": return (e.style?.pageBreakBefore ? "<w:p><w:r><w:br w:type=\"page\"/></w:r></w:p>" : "") + ((function(e) {
				const t = os(e)?.xml;
				return Boolean(t && /<w:trPr(?:\s|>)[\s\S]*?<w:jc\b[^>]*\bw:val="(?:start|end)"/.test(t));
			}(e) ? void 0 : function(e, t) {
				const n = os(e);
				if (n && !t.hasBoundaryTokens && !Ba(n.xml)) return n.semanticSignature === Ya(e) ? n.xml : void 0;
			}(e, { hasBoundaryTokens: Ld(e, t) })) ?? qc(e, (e, r) => function(e, t, n, r) {
				return "paragraph" === e.type ? Bd(e, n, r, { align: t.style?.horizontalAlign }) : Od(e, n, r);
			}(e, r, t, n)));
			default: return fe(e, "block");
		}
	}
	function Fd(e, t, n) {
		let r = "", o = 0;
		for (; o < e.length;) {
			const i = e[o], a = i.customXmlWrappers?.[0];
			if (a) {
				const i = [];
				let s = o;
				for (; s < e.length && e[s].customXmlWrappers?.[0]?.groupId === a.groupId;) {
					const t = e[s].customXmlWrappers.slice(1);
					i.push({
						...e[s],
						customXmlWrappers: t.length > 0 ? t : void 0
					}), s += 1;
				}
				r += yd(a) + Fd(i, t, n) + xd, o = s;
				continue;
			}
			const s = i.sdtWrappers?.[0];
			if (!s) {
				r += Od(i, t, n), o += 1;
				continue;
			}
			const l = [];
			let c = o;
			for (; c < e.length && e[c].sdtWrappers?.[0]?.groupId === s.groupId;) {
				const t = e[c].sdtWrappers.slice(1);
				l.push({
					...e[c],
					sdtWrappers: t.length > 0 ? t : void 0
				}), c += 1;
			}
			const u = Fd(l, t, n);
			r += `<w:sdt>${fc(s.sdtPr)}${s.sdtEndPrXml ?? ""}<w:sdtContent>${u}</w:sdtContent></w:sdt>`, o = c;
		}
		return r;
	}
	function Bd(e, t, n, r) {
		const o = e.runs.length > 0 ? e.runs : [{
			id: "",
			text: "",
			kind: "text"
		}], i = e.dropCap ? function(e) {
			const t = fu(e.style);
			return `<w:p><w:pPr><w:keepNext/><w:framePr w:dropCap="${e.type}" w:lines="${e.lines}" w:wrap="around" w:vAnchor="text" w:hAnchor="text"/><w:spacing w:after="0"/>${t ? `<w:rPr>${n = t, n.replace(/^<w:rPr>/, "").replace(/<\/w:rPr>$/, "")}</w:rPr>` : ""}</w:pPr><w:r>${t}${mu(e.text)}</w:r></w:p>`;
			var n;
		}(e.dropCap) : "", a = t.bookmarkEventsByParagraph?.get(e.id), s = t.commentEventsByParagraph?.get(e.id), l = [...(a ?? []).map((e) => ({
			offset: e.offset,
			seq: e.seq,
			xml: Pl(e)
		})), ...(s ?? []).map((e) => ({
			offset: e.offset,
			seq: e.seq,
			xml: Rl(e)
		}))], c = function(e, t) {
			const n = Za(e);
			if (!(!n?.xml || !n.semanticSignature || t.hasOverrides || t.hasBoundaryTokens || Ba(n.xml) || Da.test(n.xml) || La.test(n.xml))) return n.semanticSignature === Va(e) ? n.xml : void 0;
		}(e, {
			hasOverrides: Boolean(r),
			hasBoundaryTokens: l.length > 0
		});
		if (c) return c;
		const u = (r) => bd(r, t, e.style?.styleId, n, Fd), d = 0 === l.length ? o.map(u) : void 0, p = 0 === l.length ? kd(o, u) : function(e, t, n, r, o) {
			const i = [...t].sort((e, t) => e.offset - t.offset || e.seq - t.seq);
			let a = 0, s = 0, l = kd(e, (e) => {
				let t = "";
				const l = s, c = l + e.text.length;
				for (; a < i.length && i[a].offset <= l;) t += i[a].xml, a += 1;
				if (function(e) {
					return "text" === e.kind || "sym" === e.kind;
				}(e) && e.text.length > 0) {
					let s = l;
					for (; a < i.length && i[a].offset < c;) {
						const c = i[a];
						c.offset > s && (t += bd({
							...e,
							text: e.text.slice(s - l, c.offset - l)
						}, n, r, o, Fd)), t += c.xml, a += 1, s = c.offset;
					}
					s < c && (t += bd({
						...e,
						text: e.text.slice(s - l)
					}, n, r, o, Fd));
				} else t += bd(e, n, r, o, Fd);
				return s = c, t;
			});
			for (; a < i.length;) l += i[a].xml, a += 1;
			return l;
		}(o, l, t, e.style?.styleId, n), f = function(e) {
			return Za(e)?.attributes;
		}(e), h = f ? ` ${f}` : "", g = function(e, t, n) {
			const r = Za(e)?.paragraphProperties;
			return !r || Nd(r.xml) ? t : n || e.list || r.semanticSignature !== Ga(e) ? Cd(r.xml, t) : r.xml;
		}(e, nu(e, t.numberingInfo, n, r), Boolean(r));
		if (d) {
			const t = Dd(e, g, d, {
				hasOverrides: Boolean(r),
				hasBoundaryTokens: !1
			});
			if (t) return t;
		}
		return `${i}<w:p${h}>${g}${p}</w:p>`;
	}
	const Ud = `xmlns:w="${Cr}" xmlns:w14="${_r}" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml" xmlns:w16du="http://schemas.microsoft.com/office/word/2023/wordml/word16du" xmlns:r="${Ar}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"`;
	function zd(e) {
		return e.blocks && Ds(e.blocks) === e.text ? e.blocks : void 0;
	}
	function jd(e, t, n) {
		const r = e.comments.map(({ comment: e, wId: r, paraId: o }) => {
			const i = void 0 !== e.date ? ` w:date="${new Date(e.date).toISOString().replace(/\.\d{3}Z$/, "Z")}"` : "", a = void 0 !== e.dateUtc ? ` w16du:dateUtc="${new Date(e.dateUtc).toISOString().replace(/\.\d{3}Z$/, "Z")}"` : "", s = e.initials ? ` w:initials="${Pr(e.initials)}"` : "", l = zd(e), c = l && t ? function(e, t) {
				const n = /<w:p\b([^>]*)>/;
				return n.test(e) ? e.replace(n, (e, n) => `<w:p${n.replace(/\s+w14:paraId="[^"]*"/g, "")} w14:paraId="${t}">`) : `<w:p w14:paraId="${t}"/>${e}`;
			}(Fd(l, t, n), o) : `<w:p w14:paraId="${o}">${u = e.text, `<w:r>${u.split("\n").map((e, t) => `${t > 0 ? "<w:br/>" : ""}<w:t xml:space="preserve">${Pr(e)}</w:t>`).join("")}</w:r>`}</w:p>`;
			var u;
			return `<w:comment w:id="${r}" w:author="${Pr(e.author)}"${i}${a}${s}>${c}</w:comment>`;
		}).join("");
		return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments ${Ud}>${r}</w:comments>`;
	}
	function Hd(e) {
		return void 0 !== e && Number.isSafeInteger(e) && e >= 1;
	}
	function qd(e) {
		let t = 1;
		for (const r of Object.values(e)) Hd(r.docxId) && (t = Math.max(t, r.docxId + 1));
		const n = /* @__PURE__ */ new Set();
		return (e) => {
			if (Hd(e.docxId) && !n.has(e.docxId)) return n.add(e.docxId), e.docxId;
			for (; n.has(t);) t += 1;
			const r = t;
			return n.add(r), t += 1, r;
		};
	}
	function Wd(e) {
		const t = e.footnotes?.items;
		if (!t) return [];
		const n = /* @__PURE__ */ new Map(), r = qd(t);
		for (const { run: o } of function(e) {
			return ks(e, "footnoteReference");
		}(e)) {
			const e = he(o);
			if (!e || n.has(e.footnoteId)) continue;
			const i = t[e.footnoteId];
			i && n.set(e.footnoteId, {
				footnoteId: e.footnoteId,
				docxId: r(i),
				footnote: i
			});
		}
		return Array.from(n.values());
	}
	function Xd(e) {
		if (0 === e.length) return [Vd()];
		const [t, ...n] = e;
		return "paragraph" !== t.type ? [
			Vd(!0),
			t,
			...n
		] : [(r = t, {
			...r,
			runs: [{
				id: "synthetic:footnoteRef",
				text: "",
				kind: "text",
				styles: {
					styleId: "FootnoteReference",
					superscript: !0
				},
				__isFootnoteRefMarker: !0
			}, ...r.runs],
			style: r.style?.styleId ? r.style : {
				...r.style ?? {},
				styleId: "FootnoteText"
			}
		}), ...n];
		var r;
	}
	function Vd(e = !0) {
		return {
			id: "synthetic:footnote-body-empty",
			type: "paragraph",
			runs: [...e ? [{
				id: "synthetic:footnoteRef",
				text: "",
				kind: "text",
				styles: {
					styleId: "FootnoteReference",
					superscript: !0
				},
				__isFootnoteRefMarker: !0
			}] : [], {
				id: "synthetic:footnote-body-empty-text",
				text: "",
				kind: "text"
			}],
			style: { styleId: "FootnoteText" }
		};
	}
	function Gd(e) {
		const t = e.endnotes?.items;
		if (!t) return [];
		const n = /* @__PURE__ */ new Map(), r = qd(t);
		for (const { run: o } of function(e) {
			return ks(e, "endnoteReference");
		}(e)) {
			const e = me(o);
			if (!e || n.has(e.endnoteId)) continue;
			const i = t[e.endnoteId];
			i && n.set(e.endnoteId, {
				endnoteId: e.endnoteId,
				docxId: r(i),
				endnote: i
			});
		}
		return Array.from(n.values());
	}
	function Zd(e) {
		if (0 === e.length) return [Yd()];
		const [t, ...n] = e;
		return "paragraph" !== t.type ? [
			Yd(!0),
			t,
			...n
		] : [(r = t, {
			...r,
			runs: [{
				id: "synthetic:endnoteRef",
				text: "",
				kind: "text",
				styles: {
					styleId: "EndnoteReference",
					superscript: !0
				},
				__isEndnoteRefMarker: !0
			}, ...r.runs],
			style: r.style?.styleId ? r.style : {
				...r.style ?? {},
				styleId: "EndnoteText"
			}
		}), ...n];
		var r;
	}
	function Yd(e = !0) {
		return {
			id: "synthetic:endnote-body-empty",
			type: "paragraph",
			runs: [...e ? [{
				id: "synthetic:endnoteRef",
				text: "",
				kind: "text",
				styles: {
					styleId: "EndnoteReference",
					superscript: !0
				},
				__isEndnoteRefMarker: !0
			}] : [], {
				id: "synthetic:endnote-body-empty-text",
				text: "",
				kind: "text"
			}],
			style: { styleId: "EndnoteText" }
		};
	}
	const Jd = [
		"wholeTable",
		"band1Horz",
		"band2Horz",
		"band1Vert",
		"band2Vert",
		"firstCol",
		"lastCol",
		"firstRow",
		"lastRow",
		"nwCell",
		"neCell",
		"swCell",
		"seCell"
	];
	function Qd(e) {
		const t = {
			...e.borders ? {
				...e.borders.borderTop ? { borderTop: e.borders.borderTop } : {},
				...e.borders.borderLeft ? { borderLeft: e.borders.borderLeft } : {},
				...e.borders.borderBottom ? { borderBottom: e.borders.borderBottom } : {},
				...e.borders.borderRight ? { borderRight: e.borders.borderRight } : {}
			} : {},
			...e.shading ? { shading: e.shading } : {},
			...e.cellStyle
		};
		return Object.keys(t).length > 0 ? Ql({
			id: "table-style-cell",
			blocks: [],
			style: t
		}) : "";
	}
	function Kd(e, t) {
		if ("number" == typeof t) return `<w:${e} w:w="${Dr(t) ?? 0}" w:type="dxa"/>`;
		if ("string" == typeof t && t.endsWith("%")) {
			const n = Number.parseFloat(t);
			return Number.isFinite(n) ? `<w:${e} w:w="${Math.round(50 * n)}" w:type="pct"/>` : "";
		}
		return "auto" === t ? `<w:${e} w:w="0" w:type="auto"/>` : "";
	}
	function ep(e) {
		if (!e) return "";
		const t = [];
		void 0 !== e.rowBandSize && t.push(`<w:tblStyleRowBandSize w:val="${e.rowBandSize}"/>`), void 0 !== e.colBandSize && t.push(`<w:tblStyleColBandSize w:val="${e.colBandSize}"/>`);
		const n = Kd("tblW", e.width);
		n && t.push(n);
		const r = Kd("tblInd", e.indentLeft);
		r && t.push(r);
		const o = Kd("tblCellSpacing", e.cellSpacing);
		if (o && t.push(o), e.align && t.push(`<w:jc w:val="${e.align}"/>`), e.layout && t.push(`<w:tblLayout w:type="${e.layout}"/>`), void 0 !== e.bidiVisual && t.push(`<w:bidiVisual w:val="${e.bidiVisual ? "1" : "0"}"/>`), e.defaultCellMargins) {
			const n = Object.entries(e.defaultCellMargins).map(([e, t]) => `<w:${e} w:w="${Dr(t) ?? 0}" w:type="dxa"/>`).join("");
			n && t.push(`<w:tblCellMar>${n}</w:tblCellMar>`);
		}
		if (e.borders) {
			const { borders: n } = e, r = mo.filter(([, e]) => !!n[e]).map(([e, t]) => `<w:${e} ${zl(n[t])}`).join("");
			r && t.push(`<w:tblBorders>${r}</w:tblBorders>`);
		}
		return t.length > 0 ? `<w:tblPr>${Ul(t, Ll)}</w:tblPr>` : "";
	}
	function tp(e, t) {
		const n = [], r = t.paragraphStyle ? tu(t.paragraphStyle) : "";
		r && n.push(r);
		const o = t.textStyle ? fu(t.textStyle) : "";
		o && n.push(o);
		const i = ep(t.tableStyle);
		i && n.push(i);
		const a = t.rowStyle ? tc(t.rowStyle) : "";
		a && n.push(a);
		const s = Qd(t);
		return s && n.push(s), 0 === n.length ? "" : `<w:tblStylePr w:type="${Pr(e)}">${n.join("")}</w:tblStylePr>`;
	}
	function np(e, t) {
		const n = Object.values(e).map((e) => function(e, t) {
			const n = [];
			n.push(`<w:name w:val="${Pr(e.name)}"/>`), e.basedOn && n.push(`<w:basedOn w:val="${Pr(e.basedOn)}"/>`), e.nextStyle && n.push(`<w:next w:val="${Pr(e.nextStyle)}"/>`), void 0 !== e.uiPriority && n.push(`<w:uiPriority w:val="${Math.max(0, Math.floor(e.uiPriority))}"/>`);
			for (const r of [
				"qFormat",
				"semiHidden",
				"unhideWhenUsed"
			]) {
				const t = e[r];
				void 0 !== t && n.push(t ? `<w:${r}/>` : `<w:${r} w:val="off"/>`);
			}
			if (("paragraph" === e.type || "table" === e.type) && e.paragraphStyle) {
				const r = t?.get(e.id), o = r ? `<w:numPr><w:ilvl w:val="${r.level}"/><w:numId w:val="${r.numId}"/></w:numPr>` : void 0, i = tu(e.paragraphStyle, o);
				i && n.push(i);
			}
			if (e.textStyle) {
				const t = fu(e.textStyle);
				t && n.push(t);
			}
			if ("table" === e.type && e.tableStyle) {
				const t = e.tableStyle, r = ep(t);
				if (r && n.push(r), t.conditionalFormats) {
					const e = [...Jd.filter((e) => e in t.conditionalFormats), ...Object.keys(t.conditionalFormats).filter((e) => !Jd.includes(e))];
					for (const r of e) {
						const e = t.conditionalFormats[r];
						if (e) {
							const t = tp(r, e);
							t && n.push(t);
						}
					}
				}
			}
			return `<w:style w:type="${"character" === e.type ? "character" : "table" === e.type ? "table" : "paragraph"}" w:styleId="${Pr(e.id)}"${e.isDefault ? " w:default=\"1\"" : ""}${void 0 !== e.customStyle ? ` w:customStyle="${e.customStyle ? "1" : "0"}"` : ""}>${Ul(n, Ol)}</w:style>`;
		}(e, t)).join("");
		return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:w14="${_r}">${n}</w:styles>`;
	}
	function rp(e, t, n, r, o, i, a, s, l, c = !1, u, d = [], p = []) {
		const f = u ? Object.keys(Us).filter((e) => Boolean(u[e])).map((e) => `<Override PartName="/${Us[e].path}" ContentType="${Us[e].contentType}"/>`).join("") : "", h = Array.from(new Set(d)).map((e) => `<Override PartName="/${Pr(e)}" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`).join(""), m = p.map((e) => `<Override PartName="/${Pr(e.path)}" ContentType="${e.contentType}"/>`).join(""), g = r.map((e) => {
			const t = "header" === e.kind ? "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml" : "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml";
			return `<Override PartName="/word/${e.path}" ContentType="${t}"/>`;
		}).join("");
		return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${function(e) {
			const t = /* @__PURE__ */ new Set();
			let n = "";
			for (const r of e) {
				const e = r.toLowerCase();
				if (t.has(e)) continue;
				const o = Xn[e];
				o && (t.add(e), n += `<Default Extension="${e}" ContentType="${o}"/>`);
			}
			return n;
		}(t)}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${a ? "<Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/>" : ""}${e ? "<Override PartName=\"/word/numbering.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml\"/>" : ""}${n ? "<Override PartName=\"/word/settings.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml\"/>" : ""}${o ? "<Override PartName=\"/word/footnotes.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml\"/>" : ""}${i ? "<Override PartName=\"/word/endnotes.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.endnotes+xml\"/>" : ""}${s ? "<Override PartName=\"/word/comments.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml\"/><Override PartName=\"/word/commentsExtended.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtended+xml\"/>" : ""}${l ? "<Override PartName=\"/word/fontTable.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml\"/>" : ""}${c ? "<Override PartName=\"/word/theme/theme1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.theme+xml\"/>" : ""}${f}${h}${m}${g}</Types>`;
	}
	const op = {
		decimal: "decimal",
		lowerRoman: "lowerRoman",
		upperRoman: "upperRoman",
		lowerLetter: "lowerLetter",
		upperLetter: "upperLetter",
		symbol: "symbol"
	}, ip = {
		continuous: "continuous",
		eachSection: "eachSect"
	};
	function ap(e, t) {
		if (!t) return null;
		const n = [];
		return t.numberFormat && n.push(`<w:numFmt w:val="${op[t.numberFormat]}"/>`), void 0 !== t.startAt && n.push(`<w:numStart w:val="${Math.max(1, t.startAt)}"/>`), t.restart && n.push(`<w:numRestart w:val="${ip[t.restart]}"/>`), n.length > 0 ? `<w:${e}>${n.join("")}</w:${e}>` : null;
	}
	function sp(e, t, n, r, o, i, a, s, l) {
		const c = [];
		l && c.push("<w:mirrorMargins/>"), s && c.push(s);
		const u = Dr(t);
		null !== u && Number.isFinite(u) && u > 0 && c.push(`<w:defaultTabStop w:val="${u}"/>`), i?.autoHyphenation && c.push("<w:autoHyphenation/>"), void 0 !== i?.consecutiveHyphenLimit && i.consecutiveHyphenLimit >= 0 && c.push(`<w:consecutiveHyphenLimit w:val="${i.consecutiveHyphenLimit}"/>`);
		const d = Dr(i?.hyphenationZone);
		null !== d && c.push(`<w:hyphenationZone w:val="${d}"/>`), i?.doNotHyphenateCaps && c.push("<w:doNotHyphenateCaps/>");
		const p = ap("footnotePr", n);
		p && c.push(p);
		const f = ap("endnotePr", r);
		return f && c.push(f), e && c.push("<w:evenAndOddHeaders/>"), o && c.push("<w:compat><w:allowSpaceOfSameStyleInTable/></w:compat>"), c.push(function(e) {
			if (!e) return "";
			const t = Object.entries(e);
			if (t.length > 256) return "";
			const n = /* @__PURE__ */ new Set(), r = [];
			for (const [o, i] of t) {
				if (!Fr(o) || "string" != typeof i || !Br(i)) return "";
				const e = o.toLowerCase();
				if (n.has(e) || "__proto__" === e || "prototype" === e || "constructor" === e) return "";
				n.add(e), r.push("<w:docVar w:name=\"" + Pr(o) + "\" w:val=\"" + Pr(i) + "\"/>");
			}
			return r.length ? "<w:docVars>" + r.join("") + "</w:docVars>" : "";
		}(a)), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="${Cr}">${c.join("")}</w:settings>`;
	}
	function lp(e, t, n = [], r = []) {
		let o = "";
		for (const i of t) o += `<Relationship Id="${i.rId}" Type="${Ar}/hyperlink" Target="${Pr(i.href)}" TargetMode="External"/>`;
		for (const i of e) {
			const e = "linked" === i.kind ? " TargetMode=\"External\"" : "";
			o += `<Relationship Id="${i.rId}" Type="${Ar}/image" Target="${Pr(i.target)}"${e}/>`;
		}
		for (const i of r) for (const e of i.parts) o += `<Relationship Id="${e.rId}" Type="${"drawing" === e.attribute ? e.relationship : Ar + "/" + e.relationship}" Target="${Pr(e.path.slice(5))}"/>`;
		for (const i of n) o += `<Relationship Id="${i.rId}" Type="${Ar}/chart" Target="${Pr(i.target)}"/>`;
		return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${$r}">${o}</Relationships>`;
	}
	function cp(e, t) {
		t(e);
		for (const n of e.runs) "textBox" === n.kind && up(n.textBox.blocks, t);
	}
	function up(e, t) {
		for (const n of e) switch (n.type) {
			case "paragraph":
				cp(n, t);
				break;
			case "table":
				for (const e of n.rows) for (const n of e.cells) up(n.blocks, t);
				break;
			default: fe(n, "block");
		}
	}
	function dp(e, t) {
		for (let n = 0; n < e.attributes.length; n += 1) {
			const r = e.attributes.item(n);
			if (r?.localName === t) return r.value;
		}
	}
	function pp(e, t, n) {
		if (!e) return 0;
		const r = new b.DOMParser().parseFromString(e, "application/xml");
		let o = 0;
		for (const i of Array.from(r.getElementsByTagNameNS(Cr, t))) {
			const e = dp(i, n);
			if (!e || !/^\d+$/.test(e)) continue;
			const t = Number.parseInt(e, 10);
			Number.isSafeInteger(t) && (o = Math.max(o, t));
		}
		return o;
	}
	function fp(e, t) {
		return void 0 !== e && Number.isSafeInteger(e) && e >= t;
	}
	function hp(e) {
		const t = /* @__PURE__ */ new Map(), n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Map(), o = [], i = /* @__PURE__ */ new Set(), a = /* @__PURE__ */ new Set(), s = function(e) {
			const t = e.sourcePackage;
			if (!t) return;
			const n = t.parts[t.mainDocumentPart]?.relationships?.find((e) => "External" !== e.targetMode && e.type.endsWith("/numbering") && Boolean(e.resolvedTarget)), r = n?.resolvedTarget ? t.parts[n.resolvedTarget] : void 0;
			return "xml" === r?.kind ? r.data : void 0;
		}(e);
		let l = Math.max(1, pp(s, "abstractNum", "abstractNumId") + 1), c = Math.max(1, pp(s, "num", "numId") + 1);
		const u = (e) => {
			if (fp(e, 0) && !i.has(e)) return i.add(e), e;
			for (; i.has(l);) l += 1;
			const t = l;
			return l += 1, i.add(t), t;
		}, d = (e) => {
			if (fp(e, 1) && !a.has(e)) return a.add(e), e;
			for (; a.has(c);) c += 1;
			const t = c;
			return c += 1, a.add(t), t;
		}, p = [], f = (e) => {
			e.list && p.push(e);
		};
		for (const b of Fe(e)) up(b.blocks, f), b.header && up(b.header, f), b.firstPageHeader && up(b.firstPageHeader, f), b.evenPageHeader && up(b.evenPageHeader, f), b.footer && up(b.footer, f), b.firstPageFooter && up(b.firstPageFooter, f), b.evenPageFooter && up(b.evenPageFooter, f);
		const h = (e, t) => {
			const n = Math.max(0, e.level ?? 0), i = e.bulletGlyph ?? "", a = t ?? (e.instanceId ? `instance:${e.instanceId}` : `legacy:${e.kind}:${n}:${i}`);
			let s = r.get(a);
			if (!s) {
				const t = fn(e), n = void 0 !== t?.sourceNumId && e.instanceId === String(t.sourceNumId);
				s = {
					abstractNumId: u(n ? t.sourceAbstractNumId : void 0),
					numId: d(n ? t.sourceNumId : void 0),
					...t?.multiLevelType ? { multiLevelType: t.multiLevelType } : {},
					levels: []
				}, r.set(a, s), o.push(s);
			}
			if (!s.levels.some((e) => e.level === n)) {
				const t = fn(e), r = function(e) {
					const t = fn(e);
					if (t?.format && t.importedKind === e.kind && t.importedFormat === e.format) return t.format;
				}(e);
				s.levels.push({
					kind: e.kind,
					level: n,
					format: e.format,
					startAt: e.startAt,
					levelText: e.levelText,
					nullText: e.nullText,
					suffix: e.suffix,
					alignment: e.alignment,
					legal: e.legal,
					bulletGlyph: e.bulletGlyph,
					bulletFont: e.bulletFont,
					...t ? { ooxml: {
						...t,
						...r ? { format: r } : { format: void 0 }
					} } : {}
				});
			}
			return {
				numId: s.numId,
				level: n
			};
		}, m = /* @__PURE__ */ new Map(), g = /* @__PURE__ */ new Map();
		let w;
		for (const b of p) {
			const e = b.list, n = e.instanceId ? `instance:${e.instanceId}` : `legacy:${e.kind}:${e.level ?? 0}:${e.bulletGlyph ?? ""}`, r = m.get(n) ?? 0;
			let o;
			m.set(n, r + 1), "number" == typeof e.startAt && r > 0 ? (w?.baseKey === n && w.startAt === e.startAt || (w = {
				baseKey: n,
				startAt: e.startAt,
				key: `${n}:restart:${b.id}`
			}), g.set(n, w.key), o = w.key) : g.has(n) ? (o = g.get(n), w = void 0) : w = void 0, t.set(b.id, h(e, o));
		}
		for (const b of Object.values(e.styles ?? {})) "paragraph" === b.type && b.paragraphStyle?.list && n.set(b.id, h(b.paragraphStyle.list));
		return {
			numberingInfo: t,
			definitions: o,
			styleNumbering: n
		};
	}
	const mp = `xmlns:w="${Cr}" xmlns:w14="${_r}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:r="${Ar}"`;
	function gp(e, t, n) {
		const r = Rr(e.width, 12240), o = Rr(e.height, 15840), i = e.margins, a = "landscape" === e.orientation ? " w:orient=\"landscape\"" : "", s = [
			t?.header?.first ? `<w:headerReference w:type="first" r:id="${t.header.first.relId}"/>` : "",
			t?.header?.even ? `<w:headerReference w:type="even" r:id="${t.header.even.relId}"/>` : "",
			t?.header?.default ? `<w:headerReference w:type="default" r:id="${t.header.default.relId}"/>` : "",
			t?.footer?.first ? `<w:footerReference w:type="first" r:id="${t.footer.first.relId}"/>` : "",
			t?.footer?.even ? `<w:footerReference w:type="even" r:id="${t.footer.even.relId}"/>` : "",
			t?.footer?.default ? `<w:footerReference w:type="default" r:id="${t.footer.default.relId}"/>` : ""
		].join(""), l = t?.header?.first || t?.footer?.first ? "<w:titlePg/>" : "", c = n.breakType && "nextPage" !== n.breakType ? `<w:type w:val="${n.breakType}"/>` : "", u = e.columns;
		let d = "";
		if (u && u.count > 1) {
			const e = Rr(u.space, 0), t = u.separator ? " w:sep=\"1\"" : "";
			if (!1 === u.equalWidth && u.columns?.length) {
				const n = u.columns.map((e) => `<w:col w:w="${Rr(e.width, 0)}" w:space="${Rr(e.space, 0)}"/>`).join("");
				d = `<w:cols w:num="${u.count}" w:space="${e}" w:equalWidth="0"${t}>${n}</w:cols>`;
			} else d = `<w:cols w:num="${u.count}" w:space="${e}"${t}/>`;
		}
		const p = n.pageNumbering;
		let f = "";
		if (p) {
			const e = [];
			void 0 !== p.start && e.push(`w:start="${p.start}"`), p.format && e.push(`w:fmt="${Pr(p.format)}"`), p.chapterStyle && e.push(`w:chapStyle="${Pr(p.chapterStyle)}"`), p.chapterSeparator && e.push(`w:chapSep="${Pr(p.chapterSeparator)}"`), e.length > 0 && (f = `<w:pgNumType ${e.join(" ")}/>`);
		}
		const h = "sectEnd" === n.endnotePosition ? "<w:endnotePr><w:pos w:val=\"sectEnd\"/></w:endnotePr>" : "", m = n.lineNumbering, g = m ? `<w:lnNumType w:countBy="${m.countBy}" w:start="${m.start}"${void 0 !== m.distance ? ` w:distance="${Rr(m.distance, 0)}"` : ""} w:restart="${m.restart}"/>` : "", w = n.verticalAlignment && "top" !== n.verticalAlignment ? `<w:vAlign w:val="${n.verticalAlignment}"/>` : "", b = n.bidi ? "<w:bidi/>" : "", v = n.pageBorder, y = v?.color.replace("#", "").toUpperCase(), x = v ? `<w:pgBorders w:offsetFrom="page"><w:top w:val="${v.style}" w:sz="${Math.max(1, Math.round(8 * v.width))}" w:space="${Math.max(0, Math.round(v.distance ?? 0))}" w:color="${y}"/><w:left w:val="${v.style}" w:sz="${Math.max(1, Math.round(8 * v.width))}" w:space="${Math.max(0, Math.round(v.distance ?? 0))}" w:color="${y}"/><w:bottom w:val="${v.style}" w:sz="${Math.max(1, Math.round(8 * v.width))}" w:space="${Math.max(0, Math.round(v.distance ?? 0))}" w:color="${y}"/><w:right w:val="${v.style}" w:sz="${Math.max(1, Math.round(8 * v.width))}" w:space="${Math.max(0, Math.round(v.distance ?? 0))}" w:color="${y}"/></w:pgBorders>` : "", k = n.propertyRevision ? `<w:sectPrChange ${Yc(n.propertyRevision)}>${gp(n.propertyRevision.previous.pageSettings, void 0, (S = n.propertyRevision.previous, {
			id: "section:revision",
			blocks: [],
			pageSettings: S.pageSettings,
			...void 0 !== S.pageBorder ? { pageBorder: S.pageBorder } : {},
			...S.pageNumbering ? { pageNumbering: S.pageNumbering } : {},
			...S.verticalAlignment ? { verticalAlignment: S.verticalAlignment } : {},
			...void 0 !== S.bidi ? { bidi: S.bidi } : {},
			...S.breakType ? { breakType: S.breakType } : {}
		}))}</w:sectPrChange>` : "";
		var S;
		return `<w:sectPr>${s}${h}${l}${c}<w:pgSz w:w="${r}" w:h="${o}"${a}/><w:pgMar w:top="${Rr(i.top, 1440)}" w:right="${Rr(i.right, 1440)}" w:bottom="${Rr(i.bottom, 1440)}" w:left="${Rr(i.left, 1440)}" w:header="${Rr(i.header, 720)}" w:footer="${Rr(i.footer, 720)}" w:gutter="${Rr(i.gutter, 0)}"/>${g}${f}${d}${w}${b}${x}${k}</w:sectPr>`;
	}
	function wp(e, t, n) {
		const r = Fe(e).map((r, o) => Fd(r.blocks, t, e.styles) + gp(r.pageSettings, n[o], r)).join(""), o = e.design?.pageColor?.replace("#", "").toUpperCase();
		return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${mp}>${o ? `<w:background w:color="${o}"/>` : ""}<w:body>${r}</w:body></w:document>`;
	}
	function bp(e, t, n, r, o) {
		const i = "header" === e ? "hdr" : "ftr", a = "header" === e && "text" === o?.kind && o.text ? `<w:pict xmlns:v="urn:schemas-microsoft-com:vml"><v:shape type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:468pt;height:216pt;z-index:-251654144;rotation:${o.rotation ?? -45}" fillcolor="${o.color ?? "#94a3b8"}" fillopacity="${o.opacity ?? .25}"><v:textpath on="true" string="${Pr(o.text)}" style="font-family:${Pr(o.fontFamily ?? "Arial")};font-size:${o.fontSize ?? 48}pt"/></v:shape></w:pict>` : "header" === e && "image" === o?.kind && n.images.some((e) => "__watermark" === e.runId) ? `<w:pict xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><v:shape type="#_x0000_t75" style="position:absolute;margin-left:0;margin-top:0;width:468pt;height:216pt;z-index:-251654144;rotation:${o.rotation ?? -45}" fillcolor="${o.color ?? "#ffffff"}" fillopacity="${o.opacity ?? .25}" stroked="f"><v:imagedata r:id="rIdWatermark" o:title="Watermark"/></v:shape></w:pict>` : "";
		return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${i} ${mp}>${a}${Fd(t, n, r)}</w:${i}>`;
	}
	function vp(e) {
		const t = [], n = [], r = [], o = (e, t) => {
			(e.separator ? e.result : e.code).push(t);
		}, i = (e, t) => {
			n.push({
				kind: e,
				point: t
			});
		};
		for (const [a, s] of e.entries()) {
			let e = 0;
			for (const [n, l] of s.runs.entries()) {
				const c = {
					paragraphId: s.id,
					paragraphIndex: a,
					runId: l.id,
					runIndex: n,
					offset: e
				};
				e += l.text.length;
				const u = r.at(-1);
				if ("fieldChar" === l.kind) switch (l.fieldChar.kind) {
					case "begin": {
						const e = {
							index: t.length,
							parentIndex: u?.index ?? null,
							begin: c,
							beginMarker: { ...l.fieldChar },
							code: [],
							result: []
						};
						u && o(u, {
							kind: "nested",
							fieldIndex: e.index
						}), t.push(e), r.push(e);
						break;
					}
					case "separate":
						u ? u.separator ? i("duplicate-separator", c) : u.separator = c : i("orphan-separator", c);
						break;
					case "end": u ? (u.end = c, r.pop()) : i("orphan-end", c);
				}
				else "fieldInstruction" === l.kind ? u ? (u.separator && i("instruction-after-separator", c), o(u, {
					kind: "instruction",
					point: c,
					raw: l.fieldInstruction
				})) : i("orphan-instruction", c) : u && o(u, {
					kind: "run",
					point: c
				});
			}
		}
		for (const a of r) i("unclosed-field", a.begin);
		return {
			spans: t,
			diagnostics: n
		};
	}
	const yp = /* @__PURE__ */ new Set([
		"DATE",
		"TIME",
		"CREATEDATE",
		"SAVEDATE",
		"PRINTDATE"
	]), xp = {
		DATE: {
			key: "now",
			dependency: "clock"
		},
		TIME: {
			key: "now",
			dependency: "clock"
		},
		CREATEDATE: {
			key: "created",
			dependency: "created"
		},
		SAVEDATE: {
			key: "saved",
			dependency: "saved"
		},
		PRINTDATE: {
			key: "printed",
			dependency: "printed"
		}
	}, kp = /* @__PURE__ */ new Set([
		"PAGE",
		"NUMPAGES",
		"SECTION",
		"SECTIONPAGES"
	]), Sp = /* @__PURE__ */ new Set(["REF", "PAGEREF"]), Np = {
		PAGE: {
			key: "pageNumber",
			dependency: "page"
		},
		NUMPAGES: {
			key: "totalPages",
			dependency: "document-pages"
		},
		SECTION: {
			key: "sectionNumber",
			dependency: "section"
		},
		SECTIONPAGES: {
			key: "sectionPages",
			dependency: "section-pages"
		}
	};
	function Ep(e) {
		const t = Mi(e);
		if (t.error || !t.command) return;
		const n = t.tokens.slice(1);
		if ("DOCPROPERTY" === t.command) {
			if (1 !== n.length && 3 !== n.length) return;
			const e = n[0];
			if (!e || "word" !== e.kind && "quoted" !== e.kind || e.value.length < 1 || e.value.length > 128 || !/^[\p{L}][\p{L}\p{N}_ .-]*$/u.test(e.value)) return;
			if (3 === n.length && ("switch" !== n[1]?.kind || "*" !== n[1].value || "word" !== n[2]?.kind || "MERGEFORMAT" !== n[2].value)) return;
			return {
				type: "DOCPROPERTY",
				name: e.value
			};
		}
		if ("DOCVARIABLE" === t.command) {
			if (1 !== n.length || "word" !== n[0]?.kind && "quoted" !== n[0]?.kind) return;
			const e = n[0].value;
			if (e.length < 1 || e.length > 128 || !/^[\p{L}][\p{L}\p{N}_ .-]*$/u.test(e)) return;
			return {
				type: "DOCVARIABLE",
				name: e
			};
		}
		if ("IF" === t.command) {
			if (5 !== n.length) return;
			const [e, t, r, o, i] = n;
			if (!e || !t || !r || !o || !i || "word" !== e.kind && "quoted" !== e.kind || "word" !== t.kind || ![
				"=",
				"<>",
				"<",
				">",
				"<=",
				">="
			].includes(t.value) || "word" !== r.kind && "quoted" !== r.kind || "quoted" !== o.kind || "quoted" !== i.kind || [
				e,
				r,
				o,
				i
			].some((e) => e.value.length > 4096 || /[\r\n\t]/.test(e.value))) return;
			const a = (e) => "quoted" === e.kind || /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(e.value);
			if (!a(e) || !a(r)) return;
			const s = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/, l = s.test(e.value) && s.test(r.value);
			if (l && (!Number.isFinite(Number(e.value)) || !Number.isFinite(Number(r.value)))) return;
			if (!l && "=" !== t.value && "<>" !== t.value) return;
			return {
				type: "IF",
				left: e.value,
				right: r.value,
				operator: t.value,
				whenTrue: o.value,
				whenFalse: i.value,
				numeric: l
			};
		}
		if ("STYLEREF" === t.command) {
			const e = n[0];
			if (!e || "quoted" !== e.kind && "word" !== e.kind || !e.value.trim() || e.value.length > 128 || /[\r\n\t\\]/.test(e.value)) return;
			let t, r = !1;
			for (const o of n.slice(1)) {
				if ("switch" !== o.kind) return;
				const e = o.value.toLowerCase();
				if ("l" === e) {
					if (r) return;
					r = !0;
				} else {
					if ("n" !== e && "p" !== e) return;
					if (t) return;
					t = "n" === e ? "number" : "position";
				}
			}
			return t ? {
				type: "STYLEREF",
				style: e.value,
				lastOnPage: r,
				output: t
			} : {
				type: "STYLEREF",
				style: e.value,
				lastOnPage: r
			};
		}
		if ("SEQ" === t.command) {
			const e = n[0];
			if (!e || "word" !== e.kind || !/^\p{L}[\p{L}\p{N}_]{0,39}$/u.test(e.value)) return;
			const t = {
				type: "SEQ",
				identifier: e.value.toLowerCase(),
				operation: "next"
			}, r = /* @__PURE__ */ new Set();
			for (let o = 1; o < n.length; o++) {
				const e = n[o];
				if ("switch" !== e.kind) return;
				const i = e.value.toLowerCase();
				if (r.has(i)) return;
				if (r.add(i), "n" === i || "c" === i || "r" === i) {
					if ([
						"n",
						"c",
						"r"
					].filter((e) => r.has(e)).length > 1) return;
					if (t.operation = "c" === i ? "repeat" : "r" === i ? "reset" : "next", "r" === i) {
						const e = n[++o];
						if ("word" !== e?.kind || !/^\d{1,7}$/.test(e.value) || !Tp(Number(e.value))) return;
						t.reset = Number(e.value);
					}
				} else if ("s" === i) {
					const e = n[++o];
					if ("word" !== e?.kind || !/^[1-9]$/.test(e.value)) return;
					t.headingLevel = Number(e.value);
				} else {
					if ("*" !== i) return;
					{
						const e = n[++o];
						if ("word" !== e?.kind) return;
						const r = "ARABIC" === e.value.toUpperCase() ? "decimal" : _i(e.value);
						if (!r) return;
						t.format = r;
					}
				}
			}
			if (void 0 !== t.headingLevel && "next" !== t.operation) return;
			return t;
		}
		if (yp.has(t.command)) {
			const e = t.command;
			if (!n.length) return {
				type: e,
				temporal: !0
			};
			if (2 !== n.length || "switch" !== n[0]?.kind || "@" !== n[0].value || "quoted" !== n[1]?.kind || !Gs(n[1].value)) return;
			return {
				type: e,
				temporal: !0,
				picture: n[1].value
			};
		}
		if (kp.has(t.command)) {
			const e = t.command;
			if (0 === n.length) return { type: e };
			if (2 !== n.length || "switch" !== n[0]?.kind || "*" !== n[0].value || "word" !== n[1]?.kind) return;
			const r = _i(n[1].value);
			return r ? {
				type: e,
				format: r
			} : void 0;
		}
		if (Sp.has(t.command)) {
			const e = n[0];
			if (!e || "switch" === e.kind || !e.value) return;
			const r = 2 === n.length && "switch" === n[1]?.kind && "h" === n[1].value.toLowerCase();
			if (1 !== n.length && !r) return;
			const o = t.command;
			return r ? {
				type: o,
				bookmark: e.value,
				hyperlink: !0
			} : {
				type: o,
				bookmark: e.value
			};
		}
	}
	function Ip(e, t, n = []) {
		return {
			status: "preserved",
			text: e,
			reason: t,
			dependencies: n
		};
	}
	function Tp(e) {
		return "number" == typeof e && Number.isSafeInteger(e) && e >= 1 && e <= 1e6;
	}
	function Cp(e, t, n, r = !1) {
		if (r) return Ip(n, "locked");
		if ("IF_NESTED" === e.type) {
			const r = [{ kind: "literal-condition" }], o = (e) => {
				if ("literal" === e.kind) return e.value;
				const n = e.name.toLowerCase();
				return r.push("document-variable" === e.kind ? {
					kind: "document-variable",
					name: n
				} : {
					kind: "document-property",
					name: n
				}), "document-variable" === e.kind ? zr(t.documentVariables, e.name) : V(t.documentProperties, e.name);
			}, i = o(e.left), a = o(e.right);
			if (void 0 === i || void 0 === a || i.length > 4096 || a.length > 4096 || M(i) || M(a)) return Ip(n, "unresolved", r);
			const s = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/, l = s.test(i) && s.test(a) && Number.isFinite(Number(i)) && Number.isFinite(Number(a));
			if (!l && "=" !== e.operator && "<>" !== e.operator) return Ip(n, "unresolved", r);
			const c = l ? Number(i) : i, u = l ? Number(a) : a;
			let d = !1;
			switch (e.operator) {
				case "=":
					d = c === u;
					break;
				case "<>":
					d = c !== u;
					break;
				case "<":
					d = "number" == typeof c && "number" == typeof u && c < u;
					break;
				case ">":
					d = "number" == typeof c && "number" == typeof u && c > u;
					break;
				case "<=":
					d = "number" == typeof c && "number" == typeof u && c <= u;
					break;
				case ">=": d = "number" == typeof c && "number" == typeof u && c >= u;
			}
			return {
				status: "resolved",
				text: d ? e.whenTrue : e.whenFalse,
				dependencies: r
			};
		}
		if ("DOCPROPERTY" === e.type) {
			const r = [{
				kind: "document-property",
				name: e.name.toLowerCase()
			}], o = V(t.documentProperties, e.name);
			return void 0 === o ? Ip(n, "unresolved", r) : {
				status: "resolved",
				text: o,
				dependencies: r
			};
		}
		if ("DOCVARIABLE" === e.type) {
			const r = [{
				kind: "document-variable",
				name: e.name.toLowerCase()
			}], o = zr(t.documentVariables, e.name);
			return void 0 === o ? Ip(n, "unresolved", r) : {
				status: "resolved",
				text: o,
				dependencies: r
			};
		}
		if ("IF" === e.type) {
			const t = [{ kind: "literal-condition" }], n = e.numeric ? Number(e.left) : e.left, r = e.numeric ? Number(e.right) : e.right;
			let o;
			switch (e.operator) {
				case "=":
					o = n === r;
					break;
				case "<>":
					o = n !== r;
					break;
				case "<":
					o = "number" == typeof n && "number" == typeof r && n < r;
					break;
				case ">":
					o = "number" == typeof n && "number" == typeof r && n > r;
					break;
				case "<=":
					o = "number" == typeof n && "number" == typeof r && n <= r;
					break;
				case ">=": o = "number" == typeof n && "number" == typeof r && n >= r;
			}
			return {
				status: "resolved",
				text: o ? e.whenTrue : e.whenFalse,
				dependencies: t
			};
		}
		if ("STYLEREF" === e.type) {
			const r = [{
				kind: "style-text",
				name: e.style,
				lastOnPage: e.lastOnPage
			}], o = t.styleRefText?.(e.style, e.lastOnPage, e.output ?? "text");
			return "string" == typeof o && o.length > 0 ? {
				status: "resolved",
				text: o,
				dependencies: r
			} : Ip(n, "unresolved", r);
		}
		if ("SEQ" === e.type) {
			const r = [{
				kind: "sequence",
				name: e.identifier
			}];
			return Tp(t.sequenceValue) ? {
				status: "resolved",
				text: Pi(t.sequenceValue, e.format),
				dependencies: r
			} : Ip(n, "unresolved", r);
		}
		if ("temporal" in e) {
			const r = xp[e.type], o = [{ kind: r.dependency }], i = t.temporal?.[r.key];
			if (void 0 === i) return Ip(n, "unresolved", o);
			const a = e.picture ?? ("TIME" === e.type ? "HH:mm" : "pt-BR" === t.temporal?.locale ? "dd/MM/yyyy" : "M/d/yyyy");
			if (!Gs(a)) return Ip(n, "unsupported", o);
			const s = Zs(i, a, t.temporal);
			return void 0 === s ? Ip(n, "unresolved", o) : {
				status: "resolved",
				text: s,
				dependencies: o
			};
		}
		if ("bookmark" in e) {
			const r = [{
				kind: "REF" === e.type ? "bookmark-text" : "bookmark-page",
				name: e.bookmark
			}], o = "REF" === e.type ? t.bookmarkText?.(e.bookmark) : t.bookmarkPage?.(e.bookmark);
			return null === o ? {
				status: "error",
				reason: "missing-bookmark",
				text: "Error! Bookmark not defined.",
				dependencies: r
			} : "REF" === e.type && "string" == typeof o ? {
				status: "resolved",
				text: o,
				dependencies: r
			} : "number" == typeof o && Tp(o) ? {
				status: "resolved",
				text: String(o),
				dependencies: r
			} : Ip(n, "unresolved", r);
		}
		const o = Np[e.type], i = [{ kind: o.dependency }], a = t[o.key];
		return Tp(a) ? {
			status: "resolved",
			text: Pi(a, e.format),
			dependencies: i
		} : Ip(n, "unresolved", i);
	}
	function $p(e, t) {
		return JSON.stringify([e, t]);
	}
	function Ap(e) {
		const t = [], n = [], r = (e, o) => {
			for (const i of e) if ("paragraph" === i.type) t.push(i), n.push(o);
			else for (const e of i.rows) for (const t of e.cells) r(t.blocks, "cell:" + t.id);
		};
		return Fe(e).forEach((e, t) => r(e.blocks, "body:" + t)), function(e, t, n) {
			const r = /* @__PURE__ */ new Map();
			if (new Set(e.map((e) => e.id)).size !== e.length) return r;
			if (e.some((e) => e.runs.some((e) => "opaque" === e.kind || "textBox" === e.kind))) return r;
			const o = vp(e);
			if (o.diagnostics.length) return r;
			if (n && o.spans.some((e) => {
				if (!e.end) return !0;
				const t = n[e.begin.paragraphIndex];
				for (let r = e.begin.paragraphIndex; r <= e.end.paragraphIndex; r++) if (n[r] !== t) return !0;
				return !1;
			})) return r;
			const i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Map();
			for (const u of o.spans) {
				if ("SEQ" !== Mi(u.code.map((e) => "instruction" === e.kind ? e.raw : "").join("")).command) continue;
				if (null !== u.parentIndex || !u.end || u.begin.paragraphIndex !== u.end.paragraphIndex) return r;
				const e = a.get(u.begin.paragraphIndex) ?? [];
				e.push(u), a.set(u.begin.paragraphIndex, e);
			}
			const s = Array.from({ length: 9 }, () => 0);
			let l = !1;
			const c = (e) => {
				if (void 0 !== e.style?.outlineLevel) return e.style.outlineLevel;
				let n = e.style?.styleId;
				const r = /* @__PURE__ */ new Set();
				for (; n;) {
					if (r.has(n)) return;
					r.add(n);
					const e = t?.[n];
					if (!e) {
						const e = /^heading\s*([1-9])$/i.exec(n);
						return e ? Number(e[1]) - 1 : "normal" === n.toLowerCase() || "caption" === n.toLowerCase() ? null : void 0;
					}
					if (void 0 !== e.paragraphStyle?.outlineLevel) return e.paragraphStyle.outlineLevel;
					n = e.basedOn;
				}
				return null;
			};
			for (const [u, d] of e.entries()) {
				const e = c(d);
				if (void 0 === e) l = !0;
				else if ("number" == typeof e && Number.isInteger(e) && e >= 0 && e < 9) for (let t = e; t < 9; t++) s[t]++;
				for (const t of a.get(u) ?? []) {
					const e = t.code.map((e) => "instruction" === e.kind ? e.raw : "").join(""), n = Mi(e).tokens[1]?.value.toLowerCase();
					if (!n) return /* @__PURE__ */ new Map();
					const o = Ep(e), a = i.get(n);
					if ("SEQ" !== o?.type || !t.separator || t.code.some((e) => "instruction" !== e.kind) || 1 !== t.result.length || "run" !== t.result[0]?.kind || "text" !== d.runs[t.result[0].point.runIndex]?.kind || d.runs.some((e) => e.revision || e.revisionRangeMarker || e.sdtWrappers?.length) || d.sdtWrappers?.length || d.numberingRevision) {
						i.set(n, {});
						continue;
					}
					const c = t.result[0].point.runIndex, u = void 0 === o.headingLevel ? void 0 : s[o.headingLevel - 1];
					let p;
					if (p = "reset" === o.operation ? o.reset : "repeat" === o.operation ? a?.value : void 0 !== o.headingLevel ? l || a && void 0 === a.value ? void 0 : a ? a.headingLevel !== o.headingLevel ? void 0 : a.headingGeneration !== u ? 1 : a.value + 1 : 1 : a ? void 0 === a.value ? void 0 : a.value + 1 : 1, void 0 === p || !Number.isSafeInteger(p) || p < 1 || p > 1e6) i.set(n, {});
					else {
						if (t.beginMarker.fieldLock) {
							const e = d.runs[c].text;
							if (Cp(o, { sequenceValue: p }, e).text !== e) {
								i.set(n, {});
								continue;
							}
						} else r.set($p(d.id, c), p);
						i.set(n, {
							value: p,
							headingLevel: "repeat" === o.operation ? a?.headingLevel : o.headingLevel,
							headingGeneration: "repeat" === o.operation ? a?.headingGeneration : u
						});
					}
				}
			}
			return r;
		}(t, e.styles, n);
	}
	function _p(e) {
		if (!(t = e) || "caption" !== t.style?.styleId?.toLowerCase() || !t.runs.some((e) => {
			const t = function(e) {
				return "fieldInstruction" === e.kind ? e.fieldInstruction : void 0;
			}(e);
			return void 0 !== t && (/* @__PURE__ */ new RegExp("\\bSEQ\\s+Figure\\b", "i")).test(t);
		}) || e.sdtWrappers?.length || e.numberingRevision || e.runs.some((e) => e.revision || e.revisionRangeMarker || e.sdtWrappers?.length)) return;
		var t;
		const n = vp([e]);
		if (n.diagnostics.length || 1 !== n.spans.length) return;
		const r = n.spans[0];
		if (null !== r.parentIndex || !r.end || !r.separator || r.code.some((e) => "instruction" !== e.kind) || 1 !== r.result.length || "run" !== r.result[0]?.kind) return;
		const o = Ep(r.code.map((e) => "instruction" === e.kind ? e.raw : "").join(""));
		if ("SEQ" !== o?.type || "figure" !== o.identifier) return;
		const i = r.result[0].point.runIndex;
		return "text" !== e.runs[i]?.kind || i <= r.separator.runIndex || i >= r.end.runIndex ? void 0 : {
			field: o,
			begin: r.begin.runIndex,
			end: r.end.runIndex,
			result: i,
			locked: !!r.beginMarker.fieldLock
		};
	}
	function Pp(e) {
		const t = Ap(e);
		if (!t.size) return e;
		let n = !1;
		const r = (e) => e.map((e) => {
			if ("paragraph" === e.type) {
				const r = function(e, t) {
					const n = _p(e);
					if (!n || n.locked) return e;
					const r = t.get($p(e.id, n.result));
					if (void 0 === r) return e;
					const o = Pi(r, n.field.format);
					return e.runs[n.result].text === o ? e : {
						...e,
						runs: e.runs.map((e, t) => t === n.result ? {
							...e,
							text: o
						} : e)
					};
				}(e, t);
				return r !== e && (n = !0), r;
			}
			let o = !1;
			const i = e.rows.map((e) => {
				let t = !1;
				const n = e.cells.map((e) => {
					const n = r(e.blocks);
					return n.some((t, n) => t !== e.blocks[n]) ? (t = !0, {
						...e,
						blocks: n
					}) : e;
				});
				return t ? (o = !0, {
					...e,
					cells: n
				}) : e;
			});
			return o ? {
				...e,
				rows: i
			} : e;
		}), o = Fe(e).map((e) => {
			const t = r(e.blocks);
			return t.some((t, n) => t !== e.blocks[n]) ? {
				...e,
				blocks: t
			} : e;
		});
		return n ? {
			...e,
			sections: o
		} : e;
	}
	const Rp = "http://schemas.openxmlformats.org/drawingml/2006/main", Mp = {
		dk1: "dk1",
		lt1: "lt1",
		dk2: "dk2",
		lt2: "lt2",
		accent1: "accent1",
		accent2: "accent2",
		accent3: "accent3",
		accent4: "accent4",
		accent5: "accent5",
		accent6: "accent6",
		hlink: "hlink",
		folHlink: "folHlink"
	}, Dp = {
		majorHAnsi: "latin",
		majorEastAsia: "ea",
		majorBidi: "cs",
		minorHAnsi: "latin",
		minorEastAsia: "ea",
		minorBidi: "cs"
	};
	function Lp(e, t) {
		if (e) {
			for (const n of Array.from(e.childNodes)) if (1 === n.nodeType && n.namespaceURI === Rp && n.localName === t) return n;
		}
	}
	const Op = {
		oasis: {
			accent: "0F766E",
			heading: "115E59",
			body: "1F2937"
		},
		office: {
			accent: "4472C4",
			heading: "2F5597",
			body: "1F2937"
		},
		facet: {
			accent: "8064A2",
			heading: "604A7B",
			body: "262626"
		},
		integral: {
			accent: "70AD47",
			heading: "548235",
			body: "1F2937"
		},
		ion: {
			accent: "ED7D31",
			heading: "C55A11",
			body: "262626"
		},
		retrospect: {
			accent: "5B9BD5",
			heading: "2F75B5",
			body: "1F2937"
		}
	};
	function Fp(e) {
		const t = e?.themeData?.sourceXml;
		if (t) return e.themeData && function(e, t) {
			let n;
			try {
				n = new b.DOMParser().parseFromString(e, "application/xml");
			} catch {
				return;
			}
			if (n.getElementsByTagName("parsererror").length > 0) return;
			const r = n.documentElement;
			if (!r) return;
			const o = r.getElementsByTagNameNS(Rp, "themeElements")[0];
			if (!o) return;
			let i = !1;
			const a = Lp(o, "clrScheme");
			for (const [l, c] of Object.entries(t.colors ?? {})) {
				const e = Mp[l];
				if (!e || !c) continue;
				const t = Lp(a, e);
				if (!t) continue;
				const r = Array.from(t.childNodes).find((e) => 1 === e.nodeType && e.namespaceURI === Rp), o = c.replace(/^#/, "").toUpperCase();
				if (!r || (r.getAttribute("val") ?? "").toUpperCase() === o) continue;
				const s = n.createElementNS(Rp, "a:srgbClr");
				s.setAttribute("val", o), t.replaceChild(s, r), i = !0;
			}
			const s = Lp(o, "fontScheme");
			for (const l of ["major", "minor"]) {
				const e = t.fonts?.[l];
				if (!e) continue;
				const n = Lp(s, `${l}Font`);
				if (n) for (const [t, r] of Object.entries(e)) {
					const e = Dp[t];
					if (!e || !r) continue;
					const o = Lp(n, e);
					o && o.getAttribute("typeface") !== r && (o.setAttribute("typeface", r), i = !0);
				}
			}
			return i ? new b.XMLSerializer().serializeToString(n) : void 0;
		}(t, e.themeData) || t;
		const n = Op[e?.themeId ?? "oasis"] ?? Op.oasis, r = e?.themeData, o = (e, t) => (r?.colors?.[e] ?? t).replace(/^#/, "").toUpperCase(), i = {
			dk1: o("dk1", "000000"),
			lt1: o("lt1", "FFFFFF"),
			dk2: o("dk2", n.body),
			lt2: o("lt2", "FFFFFF"),
			accent1: o("accent1", n.accent),
			accent2: o("accent2", n.heading),
			accent3: o("accent3", "5B9BD5"),
			accent4: o("accent4", "70AD47"),
			accent5: o("accent5", "ED7D31"),
			accent6: o("accent6", "A5A5A5"),
			hlink: o("hlink", "0563C1"),
			folHlink: o("folHlink", "954F72")
		}, a = Object.entries(i).map(([e, t]) => `<a:${e}><a:srgbClr val="${t}"/></a:${e}>`).join(""), s = (e, t, n) => Pr(r?.fonts?.[e]?.[t] ?? n), l = Pr(r?.name ?? `${(e?.themeId ?? "oasis")[0].toUpperCase()}${(e?.themeId ?? "oasis").slice(1)}`), c = r?.effectsXml ?? "<a:fillStyleLst/><a:lnStyleLst/><a:effectStyleLst/><a:bgFillStyleLst/>";
		return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${l}"><a:themeElements><a:clrScheme name="${l}">${a}</a:clrScheme><a:fontScheme name="${l}"><a:majorFont><a:latin typeface="${s("major", "majorHAnsi", "Aptos Display")}"/><a:ea typeface="${s("major", "majorEastAsia", "Aptos Display")}"/><a:cs typeface="${s("major", "majorBidi", "Aptos Display")}"/></a:majorFont><a:minorFont><a:latin typeface="${s("minor", "minorHAnsi", "Aptos")}"/><a:ea typeface="${s("minor", "minorEastAsia", "Aptos")}"/><a:cs typeface="${s("minor", "minorBidi", "Aptos")}"/></a:minorFont></a:fontScheme><a:fmtScheme name="${l}">${c}</a:fmtScheme></a:themeElements></a:theme>`;
	}
	const Bp = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", Up = (e, t) => Object.hasOwn(e.parts, t), zp = (e) => /^[A-Za-z0-9_.\-/]+$/.test(e) && !e.startsWith("/") && !e.split("/").some((e) => !e || "." === e || ".." === e), jp = (e) => /^[A-Za-z0-9_.\-/]+$/.test(e);
	function Hp(e) {
		if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(e)) throw Error("Unsafe XML declaration");
		const t = new b.DOMParser({ onError: () => {
			throw Error("Malformed XML");
		} }).parseFromString(e, "application/xml").documentElement;
		if (!t) throw Error("Missing XML root");
		return t;
	}
	function qp(e) {
		const t = [], n = [e];
		for (; n.length;) {
			const e = n.pop();
			t.push(e);
			for (const t of Array.from(e.childNodes)) 1 === t.nodeType && n.push(t);
		}
		return t;
	}
	function Wp(e, t) {
		const n = e.split("/").slice(0, -1), r = t.split("/");
		for (; n.length && r.length && n[0] === r[0];) n.shift(), r.shift();
		const o = "../".repeat(n.length) + r.join("/");
		if (k(e, o) !== t) throw Error("Cannot rebase target");
		return o;
	}
	function Xp(e) {
		return {
			x: e.x + e.width / 2,
			y: e.y + e.height / 2
		};
	}
	const Vp = 9525, Gp = (e) => Math.round(e * Vp), Zp = (e) => e.slice(1).toUpperCase();
	function Yp(e, t, n, r, o, i = "") {
		const a = function(e) {
			const t = Gp(Math.min(...e.map((e) => e.x))), n = Gp(Math.min(...e.map((e) => e.y)));
			return {
				x: t,
				y: n,
				w: Math.max(1, Gp(Math.max(...e.map((e) => e.x))) - t),
				h: Math.max(1, Gp(Math.max(...e.map((e) => e.y))) - n)
			};
		}(n);
		return `<dsp:sp modelId="${e}"><dsp:nvSpPr><dsp:cNvPr id="${t}" name="SmartArt ${r ? "node" : "connector"} ${t}"/><dsp:cNvSpPr/></dsp:nvSpPr><dsp:spPr>${function(e) {
			return `<a:xfrm><a:off x="${e.x}" y="${e.y}"/><a:ext cx="${e.w}" cy="${e.h}"/></a:xfrm>`;
		}(a)}${function(e, t, n) {
			const r = e.map((e, n) => {
				const r = 0 === n ? "moveTo" : "lnTo";
				return `<a:${r}><a:pt x="${Gp(e.x) - t.x}" y="${Gp(e.y) - t.y}"/></a:${r}>`;
			}).join("");
			return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="l" t="t" r="r" b="b"/><a:pathLst><a:path w="${t.w}" h="${t.h}" fill="${n ? "norm" : "none"}" stroke="1" extrusionOk="0">${r}${n ? "<a:close/>" : ""}</a:path></a:pathLst></a:custGeom>`;
		}(n, a, r)}${r ? `<a:solidFill><a:srgbClr val="${Zp(o.fill)}"/></a:solidFill>` : "<a:noFill/>"}<a:ln w="${Gp(1.5)}"><a:solidFill><a:srgbClr val="${Zp(o.stroke)}"/></a:solidFill></a:ln></dsp:spPr>${i}</dsp:sp>`;
	}
	function Jp(e, t, n, r) {
		const o = Gp(t), i = Gp(n);
		if (!Number.isSafeInteger(o) || !Number.isSafeInteger(i) || o <= 0 || i <= 0) throw Error("Invalid diagram drawing extent");
		const a = function(e, t, n) {
			if (!Number.isFinite(t) || !Number.isFinite(n) || t <= 0 || n <= 0) throw Error("Invalid SmartArt dimensions");
			const r = Bo(e), o = {
				width: t,
				height: n,
				nodes: [],
				connectors: []
			};
			if (!r.length) return o;
			const i = Math.min(12, .04 * t, .04 * n), a = t - 2 * i, s = n - 2 * i, l = r.length, c = /* @__PURE__ */ new Map(), u = (e, t, n = function(e) {
				const { x: t, y: n, width: r, height: o } = e;
				return [
					{
						x: t,
						y: n
					},
					{
						x: t + r,
						y: n
					},
					{
						x: t + r,
						y: n + o
					},
					{
						x: t,
						y: n + o
					}
				];
			}(t), r = t) => {
				const i = {
					id: e.id,
					box: t,
					polygon: n,
					labelBox: r,
					label: []
				};
				o.nodes.push(i), c.set(e.id, i);
			};
			if ("orgChart" === e.layout || "hierarchy" === e.layout) {
				const e = [];
				for (const { node: o, depth: i } of r) (e[i] ??= []).push(o);
				const t = e.length, n = a / Math.max(...e.map((e) => e.length)), l = s / t, d = .84 * n, p = Math.min(.66 * l, 64);
				e.forEach((e, t) => e.forEach((r, o) => {
					u(r, {
						x: i + (a - e.length * n) / 2 + o * n + (n - d) / 2,
						y: i + t * l + (l - p) / 2,
						width: d,
						height: p
					});
				}));
				for (const { node: i } of r) {
					const e = i.parentId && c.get(i.parentId), t = c.get(i.id);
					if (!e) continue;
					const n = {
						x: Xp(e.box).x,
						y: e.box.y + e.box.height
					}, r = {
						x: Xp(t.box).x,
						y: t.box.y
					}, a = (n.y + r.y) / 2;
					o.connectors.push({
						points: [
							n,
							{
								x: n.x,
								y: a
							},
							{
								x: r.x,
								y: a
							},
							r
						],
						targetId: i.id,
						transition: "parTrans"
					});
				}
			} else if (("cycle" === e.layout || "relationship" === e.layout) && l <= 12) {
				const e = Math.min(.35 * a, a / Math.max(2, .72 * l)), i = Math.min(.25 * s, s / Math.max(3, .68 * l)), c = 1 === l ? 0 : (a - e) / 2, d = 1 === l ? 0 : (s - i) / 2;
				r.forEach(({ node: r }, o) => {
					const a = -Math.PI / 2 + 2 * o * Math.PI / l;
					u(r, {
						x: t / 2 + Math.cos(a) * c - e / 2,
						y: n / 2 + Math.sin(a) * d - i / 2,
						width: e,
						height: i
					});
				}), l > 1 && o.nodes.forEach((e, t) => {
					const n = o.nodes[(t + 1) % l];
					o.connectors.push({
						points: [Xp(e.box), Xp(n.box)],
						targetId: n.id,
						transition: "sibTrans"
					});
				});
			} else if ("pyramid" === e.layout) {
				const e = s / l;
				r.forEach(({ node: n }, r) => {
					const o = a * (.32 + .68 * r / l), s = a * (.32 + .68 * (r + 1) / l), c = i + r * e, d = .95 * e;
					u(n, {
						x: (t - s) / 2,
						y: c,
						width: s,
						height: d
					}, [
						{
							x: (t - o) / 2,
							y: c
						},
						{
							x: (t + o) / 2,
							y: c
						},
						{
							x: (t + s) / 2,
							y: c + d
						},
						{
							x: (t - s) / 2,
							y: c + d
						}
					], {
						x: (t - o) / 2,
						y: c,
						width: o,
						height: d
					});
				});
			} else {
				const t = "process" === e.layout, n = "list" === e.layout ? 1 : t ? Math.min(l, Math.max(1, Math.floor(a / 80))) : Math.min(l, Math.max(1, Math.ceil(Math.sqrt(l * a / s)))), c = Math.ceil(l / n), d = a / n, p = s / c, f = .86 * d, h = Math.min(.75 * p, 68);
				if (r.forEach(({ node: e }, r) => {
					const o = Math.floor(r / n);
					u(e, {
						x: i + (t && o % 2 ? n - 1 - r % n : r % n) * d + (d - f) / 2,
						y: i + o * p + (p - h) / 2,
						width: f,
						height: h
					});
				}), t) for (let e = 1; e < l; e++) o.connectors.push({
					points: [Xp(o.nodes[e - 1].box), Xp(o.nodes[e].box)],
					targetId: o.nodes[e].id,
					transition: "sibTrans"
				});
			}
			return o;
		}(e, o / Vp, i / Vp), s = function(e, t, n) {
			if (!/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(n)) throw Error("Invalid diagram drawing relationship ID");
			return Qo(e, {
				scene: t,
				relationshipId: n
			});
		}(e, a, r), l = zo(e.palette);
		let c = 1;
		const u = [...a.connectors.map((e, t) => Yp(s.connectorIds[t], c++, e.points, !1, l)), ...a.nodes.map((t) => Yp(s.nodeIds.get(t.id), c++, t.polygon, !0, l, function(e, t, n) {
			const r = e.labelBox, o = e.box, i = Math.max(100, Math.round(75 * Math.min(14, r.height / 2.4, r.width / 3)));
			return `<dsp:txBody><a:bodyPr wrap="square" anchor="ctr" lIns="${Gp(r.x - o.x + .06 * r.width)}" rIns="${Gp(o.x + o.width - r.x - r.width + .06 * r.width)}" tIns="${Gp(r.y - o.y + .07 * r.height)}" bIns="${Gp(o.y + o.height - r.y - r.height + .07 * r.height)}"><a:noAutofit/></a:bodyPr><a:lstStyle/>${t.split(/\r\n|\r|\n/).map((e) => `<a:p><a:pPr algn="ctr"/><a:r><a:rPr sz="${i}"><a:solidFill><a:srgbClr val="${Zp(n.text)}"/></a:solidFill><a:latin typeface="Arial"/></a:rPr><a:t>${Zo(e)}</a:t></a:r></a:p>`).join("")}</dsp:txBody>`;
		}(t, e.nodes.get(t.id)?.text ?? "", l)))], d = `<dsp:nvGrpSpPr><dsp:cNvPr id="0" name="SmartArt"/><dsp:cNvGrpSpPr/></dsp:nvGrpSpPr><dsp:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${o}" cy="${i}"/><a:chOff x="0" y="0"/><a:chExt cx="${o}" cy="${i}"/></a:xfrm></dsp:grpSpPr>`;
		return {
			data: s.xml,
			drawing: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><dsp:drawing xmlns:dsp="${qo}" xmlns:a="${Ho}"><dsp:spTree>${d}${u.join("")}</dsp:spTree></dsp:drawing>`
		};
	}
	const Qp = {
		orgChart: "hierRoot",
		hierarchy: "hierRoot",
		process: "lin",
		cycle: "cycle",
		list: "lin",
		relationship: "cycle",
		matrix: "snake",
		pyramid: "pyra",
		unknown: "lin"
	};
	function Kp(e) {
		const t = Qp[e], n = "cycle" === e || "relationship" === e ? "ellipse" : "rect";
		return Go("layoutDef", ` uniqueId="${Yo(e)}" minVer="12.0" defStyle="${Wo}"`, `<dgm:title val="Oasis ${e}"/><dgm:layoutNode name="diagram"><dgm:alg type="${t}"/><dgm:shape type="none"/><dgm:presOf axis="self" ptType="doc"/><dgm:forEach axis="des" ptType="node"><dgm:layoutNode name="node" styleLbl="node"><dgm:alg type="tx"/><dgm:shape type="${n}"/><dgm:presOf axis="self" ptType="node"/></dgm:layoutNode></dgm:forEach></dgm:layoutNode>`);
	}
	function ef(e) {
		const t = zo(e), n = (e) => e.slice(1).toUpperCase();
		return Go("colorsDef", ` uniqueId="${Vo(e)}" minVer="12.0"`, `<dgm:title val="Oasis ${e ?? "blue"}"/><dgm:styleLbl name="node"><dgm:fillClrLst><a:srgbClr val="${n(t.fill)}"/></dgm:fillClrLst><dgm:linClrLst><a:srgbClr val="${n(t.stroke)}"/></dgm:linClrLst><dgm:txFillClrLst><a:srgbClr val="${n(t.text)}"/></dgm:txFillClrLst></dgm:styleLbl>`);
	}
	const tf = [
		[
			"data",
			"dm",
			"diagramData",
			"diagramData"
		],
		[
			"layout",
			"lo",
			"diagramLayout",
			"diagramLayout"
		],
		[
			"style",
			"qs",
			"diagramQuickStyle",
			"diagramStyle"
		],
		[
			"colors",
			"cs",
			"diagramColors",
			"diagramColors"
		]
	];
	function nf(e, t = !1) {
		const n = tf.map(([t, n, r, o]) => ({
			attribute: n,
			relationship: r,
			rId: `rIdOasisDiagram${e}${n}`,
			path: `word/diagrams/${t}${e}.xml`,
			contentType: `application/vnd.openxmlformats-officedocument.drawingml.${o}+xml`
		}));
		return t && n.push({
			attribute: "drawing",
			relationship: "http://schemas.microsoft.com/office/2007/relationships/diagramDrawing",
			rId: `rIdOasisDiagram${e}drawing`,
			path: `word/diagrams/drawing${e}.xml`,
			contentType: "application/vnd.ms-office.drawingml.diagramDrawing+xml"
		}), n;
	}
	function rf(e, t, n) {
		const r = nf(t, void 0 !== n), o = n ? Jp(e, n.width, n.height, r[4].rId) : void 0, i = [
			o?.data ?? Jo(e),
			Kp(e.layout),
			Go("styleDef", ` uniqueId="${Wo}" minVer="12.0"`, "<dgm:title val=\"Oasis basic\"/><dgm:styleLbl name=\"node\"><dgm:style><a:lnRef idx=\"1\"><a:schemeClr val=\"accent1\"/></a:lnRef><a:fillRef idx=\"1\"><a:schemeClr val=\"accent1\"/></a:fillRef><a:effectRef idx=\"0\"><a:schemeClr val=\"accent1\"/></a:effectRef><a:fontRef idx=\"minor\"><a:schemeClr val=\"lt1\"/></a:fontRef></dgm:style></dgm:styleLbl>"),
			ef(e.palette),
			...o ? [o.drawing] : []
		];
		return r.map((e, t) => ({
			...e,
			xml: i[t]
		}));
	}
	const of = 2147483647, af = [
		"page",
		"margin",
		"column"
	], sf = [
		"paragraph",
		"page",
		"margin"
	], lf = /* @__PURE__ */ new Set([
		"left",
		"center",
		"ctr",
		"right",
		"inside",
		"outside"
	]), cf = /* @__PURE__ */ new Set([
		"top",
		"center",
		"ctr",
		"bottom",
		"inside",
		"outside"
	]);
	function uf(e, t = 0) {
		return void 0 !== e && Number.isFinite(e) ? Math.max(-2147483647, Math.min(of, Math.round(e))) : t;
	}
	function df(e) {
		return void 0 === e || !Number.isFinite(e) || e <= 0 ? 0 : Math.min(of, Math.round(e));
	}
	function pf(e, t, n, r) {
		const o = e?.relativeFrom && n.includes(e.relativeFrom) ? e.relativeFrom : t, i = e?.align && r.has(e.align) ? e.align : void 0;
		return i ? {
			relativeFrom: o,
			align: i
		} : {
			relativeFrom: o,
			offset: uf(e?.offset)
		};
	}
	function ff(e) {
		if (!e || "floating" !== e.type) return;
		const t = !0 === e.behindDoc, n = t ? "none" : "topAndBottom" === e.wrap ? "topAndBottom" : "none" === e.wrap ? "none" : "square", r = void 0 !== e.relativeHeight && Number.isFinite(e.relativeHeight) && e.relativeHeight >= 0 ? Math.min(4294967295, Math.round(e.relativeHeight)) : 0;
		return {
			type: "floating",
			distT: df(e.distT),
			distB: df(e.distB),
			distL: df(e.distL),
			distR: df(e.distR),
			simplePos: !1,
			relativeHeight: r,
			behindDoc: t,
			locked: !0 === e.locked,
			layoutInCell: !0,
			allowOverlap: !1 !== e.allowOverlap,
			positionH: pf(e.positionH, "column", af, lf),
			positionV: pf(e.positionV, "paragraph", sf, cf),
			wrap: n,
			..."square" === n && "bothSides" === e.wrapText ? { wrapText: "bothSides" } : {}
		};
	}
	function hf(e, t, n, r, o = !1) {
		const i = [], a = /* @__PURE__ */ new Map(), s = [], l = /* @__PURE__ */ new Map(), c = [], u = /* @__PURE__ */ new Map(), d = [], p = /* @__PURE__ */ new Map();
		return up(e, (e) => {
			for (const t of e.runs) {
				const e = t.styles?.link;
				if (e && !e.startsWith("#") && !p.has(e)) {
					const t = `rIdLink${d.length + 1}`;
					p.set(e, t), d.push({
						rId: t,
						href: e
					});
				}
				if ("textBox" !== t.kind || u.has(t.id) || (u.set(t.id, n.nextTextBoxDocPrId), n.nextTextBoxDocPrId += 1), "nativeChart" === t.kind && !l.has(t.id)) {
					let e = n.nextChartId, r = "", o = "";
					do
						r = `word/charts/chart${e}.xml`, o = `rIdOasisChart${e}`, e += 1;
					while (n.occupiedPartPaths?.has(r) || n.occupiedRelationshipIds?.has(o));
					n.nextChartId = e;
					const i = n.nextChartDocPrId;
					n.nextChartDocPrId += 1;
					const a = t.nativeChart, c = Number.isFinite(a.width) && a.width > 0 ? a.width : 480, u = Number.isFinite(a.height) && a.height > 0 ? a.height : 288;
					s.push({
						rId: o,
						target: r.slice(5),
						runId: t.id,
						chartPath: r,
						docPrId: i,
						cx: Math.round(c * re),
						cy: Math.round(u * re),
						width: c,
						height: u,
						...(() => {
							const e = ff(a.floating);
							return e ? { floating: e } : {};
						})(),
						xml: Ou(a.model)
					}), l.set(t.id, o);
				}
				if ("nativeSmartArt" === t.kind && !c.some((e) => e.runId === t.id)) {
					let e = n.nextSmartArtId;
					for (; nf(e, o).some((e) => n.occupiedPartPaths?.has(e.path) || n.occupiedRelationshipIds?.has(e.rId));) e++;
					n.nextSmartArtId = e + 1;
					const r = t.nativeSmartArt, i = Number.isFinite(r.width) && r.width > 0 ? r.width : 480, a = Number.isFinite(r.height) && r.height > 0 ? r.height : 288;
					c.push({
						runId: t.id,
						docPrId: n.nextSmartArtDocPrId++,
						cx: Math.round(i * re),
						cy: Math.round(a * re),
						parts: rf(r.model, e, o ? {
							width: i,
							height: a
						} : void 0)
					});
				}
				if ("image" !== t.kind) continue;
				const f = n.nextImageId, h = `rIdImg${f}`, m = {
					rId: h,
					runId: t.id,
					cx: Math.round(t.image.width * re),
					cy: Math.round(t.image.height * re),
					alt: t.image.alt,
					crop: t.image.crop,
					cropShape: t.image.cropShape,
					cropFit: t.image.cropFit,
					fillMode: t.image.fillMode,
					border: t.image.border,
					rotation: t.image.rotation,
					flipH: t.image.flipH,
					flipV: t.image.flipV,
					transparency: t.image.transparency,
					floating: t.image.floating,
					wrapPolygon: t.image.wrapPolygon
				};
				if (t.image.linkedSrc) {
					i.push({
						...m,
						kind: "linked",
						target: t.image.linkedSrc
					}), a.set(t.id, h), n.nextImageId += 1;
					continue;
				}
				const g = Le(r, t.image.src).match(/^data:([^;,]+);base64,(.*)$/);
				if (!g) continue;
				const w = Gn(g[1]);
				if (!w) continue;
				const b = g[2], v = `media/image${f}.${w}`;
				i.push({
					...m,
					kind: "embedded",
					target: v,
					base64: b
				}), a.set(t.id, h), n.nextImageId += 1;
			}
		}), {
			authorizedOpaqueFragments: n.authorizedOpaqueFragments,
			numberingInfo: t.numberingInfo,
			definitions: t.definitions,
			images: i,
			imageMap: a,
			charts: s,
			chartMap: l,
			smartArts: c,
			textBoxDocPrIds: u,
			hyperlinks: d,
			hyperlinkMap: p
		};
	}
	function mf(e, t, n) {
		n && (e.file(`word/${t}.xml`, n.xml), (n.partContext.images.length > 0 || n.partContext.hyperlinks.length > 0 || n.partContext.charts.length > 0 || n.partContext.smartArts.length > 0) && e.file(`word/_rels/${t}.xml.rels`, lp(n.partContext.images, n.partContext.hyperlinks, n.partContext.charts, n.partContext.smartArts)));
	}
	async function gf(e, t) {
		const n = Ti(t), r = n.diagnostics.filter((e) => "error" === e.level);
		if (r.length) throw new Ci(r);
		const o = new Map(n.objects.map((e) => [e.fragmentXml, {
			signature: e.signature,
			kind: e.kind,
			relationshipIds: e.relationshipIds
		}])), i = e.opaqueRelocationIntent;
		if (!i) return wf(e, o);
		const a = function(e, t, n) {
			if (t.ownerPath === n) throw Error("Same-story move does not need relationship relocation");
			if (!zp(t.ownerPath) || !zp(n) || !Up(e, n)) throw Error("Unknown or unsafe destination story");
			const r = Ti(e);
			if (r.diagnostics.some((e) => "error" === e.level)) throw Error("Opaque source inventory has errors");
			const o = r.objects.filter((e) => e.signature === t.signature), i = 1 === o.length ? o[0] : void 0;
			if (!i || i.ownerPath !== t.ownerPath || i.ordinal !== t.ordinal) throw Error("Ambiguous original object");
			if ("diagram" === i.kind && i.edges.some((e) => "http://schemas.microsoft.com/office/2007/relationships/diagramDrawing" === e.type)) throw Error("Cached SmartArt story relocation is not qualified");
			const a = e.parts[n], s = e.parts[e.mainDocumentPart], l = (t) => {
				const n = e.parts[t];
				if (!n || "xml" !== n.kind) return !1;
				const r = Hp(n.data);
				if ("http://schemas.openxmlformats.org/wordprocessingml/2006/main" !== r.namespaceURI) return !1;
				if (t === e.mainDocumentPart) return "document" === r.localName;
				const o = "hdr" === r.localName ? "header" : "ftr" === r.localName ? "footer" : void 0;
				return Boolean(o && n.contentType === "application/vnd.openxmlformats-officedocument.wordprocessingml." + o + "+xml" && s?.relationships?.some((e) => "External" !== e.targetMode && e.type === Bp + "/" + o && e.resolvedTarget === t));
			};
			if (!l(i.ownerPath) || !l(n)) throw Error("Unsupported or unlinked story");
			if (i.partPaths.includes(n) || i.partPaths.includes(i.ownerPath)) throw Error("Story-dependent object closure");
			const c = Hp(i.fragmentXml), u = Hp(a.data), d = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", p = new Set(qp(u).filter((e) => e.namespaceURI === d && "docPr" === e.localName).map((e) => e.getAttribute("id")));
			if (qp(c).some((e) => e.namespaceURI === d && "docPr" === e.localName && p.has(e.getAttribute("id")))) throw Error("Destination drawing ID collision");
			const f = e.parts[i.ownerPath]?.relationships ?? [], h = a.relationships ?? [], m = new Set(h.map((e) => e.id));
			if (m.size !== h.length) throw Error("Duplicate destination relationship IDs");
			const g = qp(u).flatMap((e) => Array.from(e.attributes).map((e) => e.value));
			let w = 1;
			const b = () => {
				let e;
				do
					e = "rIdOasisOpaque" + w++;
				while (m.has(e) || a.data.includes(e) || g.some((t) => t.includes(e)));
				return m.add(e), e;
			}, v = /* @__PURE__ */ new Map(), y = [];
			for (const E of i.relationshipIds) {
				const t = f.filter((e) => e.id === E), r = 1 === t.length ? t[0] : void 0;
				if (!(r && "External" !== r.targetMode && r.resolvedTarget && jp(r.target) && zp(r.resolvedTarget) && Up(e, r.resolvedTarget) && k(i.ownerPath, r.target) === r.resolvedTarget)) throw Error("Unsupported or ambiguous direct relationship " + E);
				const o = b();
				v.set(E, o), y.push({
					...r,
					id: o,
					target: Wp(n, r.resolvedTarget),
					targetMode: "Internal"
				});
			}
			const x = /* @__PURE__ */ new Set();
			for (const k of qp(c)) for (const e of Array.from(k.attributes)) {
				const t = e.namespaceURI === Bp || "http://purl.oclc.org/ooxml/officeDocument/relationships" === e.namespaceURI || "urn:schemas-microsoft-com:office:office" === e.namespaceURI && "relid" === e.localName, n = v.get(e.value);
				if (t && n) x.add(e.value), k.setAttributeNS(e.namespaceURI, e.name, n);
				else {
					if (!t && "http://www.w3.org/2000/xmlns/" !== e.namespaceURI && [...v.keys()].some((t) => e.value === t)) throw Error("Unknown attribute may carry a relationship reference");
					if (t && e.value && !n) throw Error("Unmapped relationship reference");
				}
			}
			if (x.size !== v.size) throw Error("Source relationship reference missing");
			const S = Ii(c);
			if (!S || S.objectKind !== i.kind) throw Error("Relocation changed object kind");
			const N = ki({
				...e,
				parts: {
					...e.parts,
					[n]: {
						...a,
						relationships: [...h, ...y]
					}
				}
			}, n, S.relationshipIds);
			if (N.issues.length || JSON.stringify(N.partPaths) !== JSON.stringify(i.partPaths)) throw Error("Relocated relationship closure differs");
			return {
				sourceOwner: i.ownerPath,
				destinationOwner: n,
				sourceOrdinal: i.ordinal,
				sourceSignature: i.signature,
				destinationRun: S,
				addedRelationships: y,
				idMapping: [...v].map(([e, t]) => ({
					from: e,
					to: t
				})),
				sharedPartPaths: [...i.partPaths]
			};
		}(t, i, i.destinationOwner).destinationRun;
		return wf(e, new Map([...o, [a.fragmentXml, {
			signature: a.signature,
			kind: a.objectKind,
			relationshipIds: a.relationshipIds
		}]]));
	}
	async function wf(e, t) {
		e = Pp(e);
		const n = new w.default(), r = hp(e), o = /* @__PURE__ */ new Set(), i = /* @__PURE__ */ new Set(), a = e.sourcePackage;
		if (a) {
			for (const e of Object.keys(a.parts)) o.add(x(e));
			for (const e of Object.keys(a.contentTypes?.overrides ?? {})) o.add(x(e));
			for (const e of a.rootRelationships ?? []) i.add(e.id);
			for (const e of Object.values(a.parts)) for (const t of e.relationships ?? []) i.add(t.id);
		}
		const s = {
			authorizedOpaqueFragments: t,
			nextImageId: 1,
			nextTextBoxDocPrId: 1000001,
			nextChartId: 1,
			nextSmartArtId: 1,
			nextSmartArtDocPrId: 3000001,
			nextChartDocPrId: 2000001,
			occupiedPartPaths: o,
			occupiedRelationshipIds: i
		}, l = Fe(e), c = function(e) {
			const t = e.design?.watermark;
			if ("image" !== t?.kind || !t.src) return;
			const n = Le(e, t.src).match(/^data:([^;,]+);base64,(.*)$/);
			if (!n) return;
			const r = Gn(n[1]);
			return r ? {
				rId: "rIdWatermark",
				runId: "__watermark",
				kind: "embedded",
				target: `media/watermark.${r}`,
				base64: n[2],
				cx: 1,
				cy: 1
			} : void 0;
		}(e), u = Wd(e), d = function(e) {
			const t = /* @__PURE__ */ new Map();
			for (const n of e) t.set(n.footnoteId, n.docxId);
			return t;
		}(u), p = u.length > 0, f = Gd(e), h = function(e) {
			const t = /* @__PURE__ */ new Map();
			for (const n of e) t.set(n.endnoteId, n.docxId);
			return t;
		}(f), m = f.length > 0, g = function(e) {
			const t = e.bookmarks;
			if (!t || 0 === t.order.length) return;
			const n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Set();
			for (const s of t.order) {
				const e = t.items[s];
				if (!e) continue;
				const o = e.docxIdHint;
				void 0 !== o && o >= 0 && !r.has(o) && (n.set(s, o), r.add(o));
			}
			let o = 0;
			for (const s of t.order) if (!n.has(s)) {
				for (; r.has(o);) o += 1;
				n.set(s, o), r.add(o), o += 1;
			}
			const i = /* @__PURE__ */ new Map(), a = (e, t) => {
				const n = i.get(e);
				n ? n.push(t) : i.set(e, [t]);
			};
			for (const s of t.order) {
				const e = t.items[s];
				if (!e) continue;
				const r = n.get(s);
				e.start && a(e.start.paragraphId, {
					kind: "start",
					offset: e.start.offset,
					seq: e.start.seq ?? 0,
					wId: r,
					name: e.name,
					...void 0 !== e.colFirst ? { colFirst: e.colFirst } : {},
					...void 0 !== e.colLast ? { colLast: e.colLast } : {}
				}), e.end && a(e.end.paragraphId, {
					kind: "end",
					offset: e.end.offset,
					seq: e.end.seq ?? 0,
					wId: r
				});
			}
			return i;
		}(e), b = function(e) {
			const t = e.comments;
			if (!t || 0 === t.order.length) return;
			const n = /* @__PURE__ */ new Map(), r = /* @__PURE__ */ new Set();
			for (const l of t.order) {
				const e = t.items[l];
				if (!e) continue;
				const o = e.docxIdHint;
				void 0 !== o && o >= 0 && !r.has(o) && (n.set(l, o), r.add(o));
			}
			let o = 0;
			for (const l of t.order) if (!n.has(l)) {
				for (; r.has(o);) o += 1;
				n.set(l, o), r.add(o), o += 1;
			}
			const i = /* @__PURE__ */ new Map(), a = (e, t) => {
				const n = i.get(e);
				n ? n.push(t) : i.set(e, [t]);
			}, s = [];
			return t.order.forEach((e, r) => {
				const o = t.items[e];
				if (!o) return;
				const i = n.get(e), l = (1073741824 + r).toString(16).toUpperCase();
				s.push({
					comment: o,
					wId: i,
					paraId: l
				}), o.start && a(o.start.paragraphId, {
					kind: "start",
					offset: o.start.offset,
					seq: o.start.seq ?? 0,
					wId: i
				}), o.end && (a(o.end.paragraphId, {
					kind: "end",
					offset: o.end.offset,
					seq: o.end.seq ?? 0,
					wId: i
				}), a(o.end.paragraphId, {
					kind: "reference",
					offset: o.end.offset,
					seq: (o.end.seq ?? 0) + .5,
					wId: i
				}));
			}), {
				eventsByParagraph: i,
				comments: s
			};
		}(e), v = (e) => (e.footnoteIdMap = d, e.endnoteIdMap = h, e.bookmarkEventsByParagraph = g, e.commentEventsByParagraph = b?.eventsByParagraph, e), y = v(hf(l.flatMap((e) => e.blocks), r, s, e, !0)), k = void 0 !== b, S = e.commentMetadataParts, N = [], E = l.map(() => ({}));
		let I = 1, T = 1;
		l.forEach((t, n) => {
			const o = (t, o, i) => {
				if (!(i && 0 !== i.length || "header" === t && "text" === e.design?.watermark?.kind || "header" === t && void 0 !== c)) return;
				const a = i ?? [], l = "header" === t ? I : T, u = `${t}${l}.xml`, d = `rId${"header" === t ? "Header" : "Footer"}${l}`, p = v(hf(a, r, s, e));
				"header" === t && c && p.images.push({ ...c }), N.push({
					kind: t,
					type: o,
					path: u,
					relId: d,
					blocks: a,
					context: p
				});
				const f = "header" === t ? "header" : "footer";
				(E[n][f] ??= {})[o] = { relId: d }, "header" === t ? I += 1 : T += 1;
			};
			o("header", "first", t.firstPageHeader), o("header", "even", t.evenPageHeader), o("header", "default", t.header), o("footer", "first", t.firstPageFooter), o("footer", "even", t.evenPageFooter), o("footer", "default", t.footer);
		});
		const C = r.definitions.length > 0, $ = l.some((e) => (e.evenPageHeader?.length ?? 0) > 0 || (e.evenPageFooter?.length ?? 0) > 0), A = $ || void 0 !== e.settings?.documentProtection || void 0 !== e.settings?.defaultTabStop || void 0 !== e.settings?.allowSpaceOfSameStyleInTable || void 0 !== e.settings?.autoHyphenation || void 0 !== e.settings?.consecutiveHyphenLimit || void 0 !== e.settings?.hyphenationZone || void 0 !== e.settings?.doNotHyphenateCaps || void 0 !== e.settings?.mirrorMargins || void 0 !== e.footnotes?.settings || void 0 !== e.endnotes?.settings || void 0 !== e.documentVariables && Object.keys(e.documentVariables).length > 0, _ = b ? hf(b.comments.flatMap(({ comment: e }) => zd(e) ?? []), r, s, e) : null;
		const P = [
			...y.images,
			...N.flatMap((e) => e.context.images),
			..._?.images ?? []
		], R = p ? function(e, t, n, r, o, i, a) {
			const s = o(t.flatMap((e) => Xd(e.footnote.blocks)));
			s.footnoteIdMap = a;
			const l = t.map((e) => {
				const t = Fd(Xd(e.footnote.blocks), s, i);
				return `<w:footnote w:id="${e.docxId}">${t}</w:footnote>`;
			}).join("");
			return {
				xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:footnotes xmlns:w="${Cr}" xmlns:w14="${_r}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="${Ar}"><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${l}</w:footnotes>`,
				partContext: s
			};
		}(0, u, 0, 0, (t) => hf(t, r, s, e), e.styles, d) : null;
		R && P.push(...R.partContext.images);
		const M = m ? function(e, t, n, r, o, i, a) {
			const s = o(t.flatMap((e) => Zd(e.endnote.blocks)));
			s.endnoteIdMap = a;
			const l = t.map((e) => {
				const t = Fd(Zd(e.endnote.blocks), s, i);
				return `<w:endnote w:id="${e.docxId}">${t}</w:endnote>`;
			}).join("");
			return {
				xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:endnotes xmlns:w="${Cr}" xmlns:w14="${_r}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="${Ar}"><w:endnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:endnote><w:endnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:endnote>${l}</w:endnotes>`,
				partContext: s
			};
		}(0, f, 0, 0, (t) => hf(t, r, s, e), e.styles, h) : null;
		M && P.push(...M.partContext.images);
		const D = [
			...y.charts,
			...N.flatMap((e) => e.context.charts),
			..._?.charts ?? [],
			...R?.partContext.charts ?? [],
			...M?.partContext.charts ?? []
		], L = [
			...y.smartArts,
			...N.flatMap((e) => e.context.smartArts),
			..._?.smartArts ?? [],
			...R?.partContext.smartArts ?? [],
			...M?.partContext.smartArts ?? []
		].flatMap((e) => e.parts), O = P.filter((e) => "embedded" === e.kind).map((e) => e.target.split(".").pop()?.toLowerCase()).filter((e) => Boolean(e)), F = null != e.styles && Object.keys(e.styles).length > 0, B = (e.fontTable?.length ?? 0) > 0, U = void 0 !== e.design;
		if (n.file("[Content_Types].xml", rp(C, O, A, N, p, m, F, k, B, U, S, D.map((e) => e.chartPath), L)), n.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${$r}"><Relationship Id="rId1" Type="${Ar}/officeDocument" Target="word/document.xml"/></Relationships>`), n.file("word/document.xml", wp(e, y, E)), F && n.file("word/styles.xml", np(e.styles, r.styleNumbering)), C && n.file("word/numbering.xml", function(e) {
			const t = e.map(({ abstractNumId: e, levels: t, multiLevelType: n }) => {
				const r = t.sort((e, t) => e.level - t.level).map(({ kind: e, level: t, format: n, startAt: r, levelText: o, nullText: i, suffix: a, alignment: s, legal: l, bulletGlyph: c, bulletFont: u, ooxml: d }) => {
					const p = "bullet" === e ? "bullet" : d?.format ?? n ?? "decimal", f = i ? "<w:lvlText w:null=\"1\"/>" : `<w:lvlText w:val="${Pr(o ?? ("bullet" === e ? c ?? "" : `%${t + 1}.`))}"/>`, h = r ?? 1, m = "bullet" === e ? u ?? "Symbol" : void 0, g = m ? `<w:rPr><w:rFonts w:ascii="${Pr(m)}" w:hAnsi="${Pr(m)}" w:hint="default"/></w:rPr>` : "", w = a && "tab" !== a ? `<w:suff w:val="${a}"/>` : "", b = l ? "<w:isLgl/>" : "", v = void 0 !== d?.restartAfterLevel ? `<w:lvlRestart w:val="${d.restartAfterLevel}"/>` : "", y = d?.paragraphStyleId ? `<w:pStyle w:val="${Pr(d.paragraphStyleId)}"/>` : "";
					return `<w:lvl w:ilvl="${t}"><w:start w:val="${h}"/><w:numFmt w:val="${Pr(p)}"/>${v}${y}${f}<w:lvlJc w:val="${s ?? "left"}"/>${w}${b}${g}</w:lvl>`;
				}).join(""), o = t[0]?.ooxml;
				return `<w:abstractNum w:abstractNumId="${e}"${n ? ` w:multiLevelType="${n}"` : ""}>${[o?.styleLink ? `<w:styleLink w:val="${Pr(o.styleLink)}"/>` : "", o?.numStyleLink ? `<w:numStyleLink w:val="${Pr(o.numStyleLink)}"/>` : ""].join("")}${r}</w:abstractNum>`;
			}).join(""), n = e.map(({ abstractNumId: e, numId: t }) => `<w:num w:numId="${t}"><w:abstractNumId w:val="${e}"/></w:num>`).join("");
			return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="${Cr}">${t}${n}</w:numbering>`;
		}(r.definitions)), (F || C || A || y.images.length > 0 || y.hyperlinks.length > 0 || y.charts.length > 0 || y.smartArts.length > 0 || N.length > 0 || p || m || k || B || U || void 0 !== S) && n.file("word/_rels/document.xml.rels", function(e, t, n, r, o, i, a, s, l, c, u = !1, d, p = [], f = []) {
			let h = "";
			s && (h += `<Relationship Id="rIdStyles" Type="${Ar}/styles" Target="styles.xml"/>`), e && (h += `<Relationship Id="rIdNum" Type="${Ar}/numbering" Target="numbering.xml"/>`), t && (h += `<Relationship Id="rIdSettings" Type="${Ar}/settings" Target="settings.xml"/>`);
			for (const m of r) h += `<Relationship Id="${m.rId}" Type="${Ar}/hyperlink" Target="${Pr(m.href)}" TargetMode="External"/>`;
			for (const m of n) {
				const e = "linked" === m.kind ? " TargetMode=\"External\"" : "";
				h += `<Relationship Id="${m.rId}" Type="${Ar}/image" Target="${Pr(m.target)}"${e}/>`;
			}
			for (const m of f) for (const e of m.parts) h += `<Relationship Id="${e.rId}" Type="${"drawing" === e.attribute ? e.relationship : Ar + "/" + e.relationship}" Target="${Pr(e.path.slice(5))}"/>`;
			for (const m of p) h += `<Relationship Id="${m.rId}" Type="${Ar}/chart" Target="${Pr(m.target)}"/>`;
			for (const m of o) {
				const e = "header" === m.kind ? "header" : "footer";
				h += `<Relationship Id="${m.relId}" Type="${Ar}/${e}" Target="${m.path}"/>`;
			}
			if (i && (h += `<Relationship Id="rIdFootnotes" Type="${Ar}/footnotes" Target="footnotes.xml"/>`), a && (h += `<Relationship Id="rIdEndnotes" Type="${Ar}/endnotes" Target="endnotes.xml"/>`), l && (h += `<Relationship Id="rIdComments" Type="${Ar}/comments" Target="comments.xml"/>`, h += "<Relationship Id=\"rIdCommentsExtended\" Type=\"http://schemas.microsoft.com/office/2011/relationships/commentsExtended\" Target=\"commentsExtended.xml\"/>"), d) for (const m of Object.keys(Us)) {
				if (!d[m]) continue;
				const e = Us[m];
				h += `<Relationship Id="${e.relationshipId}" Type="${e.relationshipType}" Target="${e.path.slice(5)}"/>`;
			}
			return c && (h += `<Relationship Id="rIdFontTable" Type="${Ar}/fontTable" Target="fontTable.xml"/>`), u && (h += `<Relationship Id="rIdTheme" Type="${Ar}/theme" Target="theme/theme1.xml"/>`), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${$r}">${h}</Relationships>`;
		}(C, A, y.images, y.hyperlinks, N, p, m, F, k, B, U, S, y.charts, y.smartArts)), S) for (const [w, x] of Object.entries(S)) x && n.file(Us[w].path, x);
		B && n.file("word/fontTable.xml", function(e) {
			const t = e.map((e) => {
				const t = [];
				if (e.altName && t.push(`<w:altName w:val="${Pr(e.altName)}"/>`), e.panose1 && t.push(`<w:panose1 w:val="${Pr(e.panose1)}"/>`), e.charset && t.push(`<w:charset w:val="${Pr(e.charset)}"/>`), e.family && t.push(`<w:family w:val="${Pr(e.family)}"/>`), e.pitch && t.push(`<w:pitch w:val="${Pr(e.pitch)}"/>`), e.sig) {
					const n = Object.entries(e.sig).map(([e, t]) => `w:${e}="${Pr(t)}"`).join(" ");
					n && t.push(`<w:sig ${n}/>`);
				}
				return `<w:font w:name="${Pr(e.name)}">${t.join("")}</w:font>`;
			}).join("");
			return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:fonts xmlns:w="${Cr}">${t}</w:fonts>`;
		}(e.fontTable)), U && n.file("word/theme/theme1.xml", Fp(e.design)), A && n.file("word/settings.xml", sp($, e.settings?.defaultTabStop, e.footnotes?.settings, e.endnotes?.settings, e.settings?.allowSpaceOfSameStyleInTable, {
			autoHyphenation: e.settings?.autoHyphenation,
			consecutiveHyphenLimit: e.settings?.consecutiveHyphenLimit,
			hyphenationZone: e.settings?.hyphenationZone,
			doNotHyphenateCaps: e.settings?.doNotHyphenateCaps
		}, e.documentVariables, e.settings?.documentProtection?.sourceXml, e.settings?.mirrorMargins));
		for (const w of N) n.file(`word/${w.path}`, bp(w.kind, w.blocks, w.context, e.styles, e.design?.watermark)), (w.context.images.length > 0 || w.context.hyperlinks.length > 0 || w.context.charts.length > 0 || w.context.smartArts.length > 0) && n.file(`word/_rels/${w.path}.rels`, lp(w.context.images, w.context.hyperlinks, w.context.charts, w.context.smartArts));
		mf(n, "footnotes", R), mf(n, "endnotes", M), b && (n.file("word/comments.xml", jd(b, _ ?? void 0, e.styles)), _ && (_.images.length > 0 || _.hyperlinks.length > 0 || _.charts.length > 0 || _.smartArts.length > 0) && n.file("word/_rels/comments.xml.rels", lp(_.images, _.hyperlinks, _.charts, _.smartArts)), n.file("word/commentsExtended.xml", function(e) {
			const t = new Map(e.comments.map(({ comment: e, paraId: t }) => [e.id, t])), n = e.comments.map(({ comment: e, paraId: n }) => {
				const r = e.parentId ? t.get(e.parentId) : void 0;
				return `<w15:commentEx w15:paraId="${n}"${r ? ` w15:paraIdParent="${r}"` : ""} w15:done="${e.resolved ? "1" : "0"}"/>`;
			}).join("");
			return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w15:commentsEx ${Ud}>${n}</w15:commentsEx>`;
		}(b)));
		for (const w of P) "embedded" === w.kind && w.base64 && n.file(`word/${w.target}`, w.base64, { base64: !0 });
		for (const w of D) n.file(w.chartPath, w.xml);
		for (const w of L) n.file(w.path, w.xml);
		return n.generateAsync({ type: "arraybuffer" });
	}
	function bf(e) {
		let t = 2166136261;
		for (const n of e) t ^= n, t = Math.imul(t, 16777619);
		return (t >>> 0).toString(16).padStart(8, "0");
	}
	async function vf(e, t) {
		return async function(e) {
			const t = await w.default.loadAsync(e), n = {};
			for (const [r, o] of Object.entries(t.files)) o.dir || (n[x(r)] = bf(await o.async("uint8array")));
			return n;
		}(await gf(e, t));
	}
	const yf = "word/document.xml";
	function xf(e) {
		let t = 2166136261;
		for (let n = 0; n < e.length; n += 1) t ^= e.charCodeAt(n), t = Math.imul(t, 16777619);
		return (t >>> 0).toString(16).padStart(8, "0");
	}
	function kf(e, t) {
		const n = t.overrides[e];
		if (n) return n;
		const r = e.includes(".") ? e.slice(e.lastIndexOf(".") + 1).toLowerCase() : "";
		return t.defaults[r];
	}
	function Sf(e, t) {
		return !(!e.endsWith(".xml") && !e.endsWith(".rels")) || "application/xml" === t || Boolean(t?.endsWith("+xml"));
	}
	async function Nf(e) {
		const t = await w.default.loadAsync(e), n = [], r = await t.file("[Content_Types].xml")?.async("string"), o = function(e) {
			const t = {
				defaults: {},
				overrides: {}
			};
			if (!e) return t;
			const n = new b.DOMParser().parseFromString(e, "application/xml").documentElement;
			if (!n) return t;
			for (let r = 0; r < n.childNodes.length; r += 1) {
				const e = n.childNodes[r];
				if (e?.nodeType !== e.ELEMENT_NODE) continue;
				const o = e;
				if ("Default" === o.localName) {
					const e = o.getAttribute("Extension")?.toLowerCase(), n = o.getAttribute("ContentType");
					e && n && (t.defaults[e] = n);
				} else if ("Override" === o.localName) {
					const e = o.getAttribute("PartName"), n = o.getAttribute("ContentType");
					e && n && (t.overrides[x(e)] = n);
				}
			}
			return t;
		}(r);
		r || n.push({
			level: "warning",
			code: "missing-content-types",
			message: "The DOCX package does not contain [Content_Types].xml."
		});
		const i = {};
		for (const [u, d] of Object.entries(t.files)) {
			if (d.dir) continue;
			const e = x(u), t = kf(e, o), n = Sf(e, t) ? "xml" : "binary", r = "xml" === n ? await d.async("string") : await d.async("base64");
			i[e] = {
				path: e,
				...t ? { contentType: t } : {},
				kind: n,
				data: r,
				encoding: "xml" === n ? "utf8" : "base64",
				originalHash: xf(r)
			};
		}
		let a = [];
		for (const [u, d] of Object.entries(i)) {
			const e = S(u);
			if (void 0 === e || "xml" !== d.kind) continue;
			const t = I(e, N(d.data), (t) => {
				n.push({
					level: "warning",
					code: "unsafe-relationship-target",
					message: `Relationship ${t.id} points outside the OPC package.`,
					...e ? { partPath: e } : {},
					relationshipId: t.id
				});
			});
			if (null === e) {
				a = t;
				continue;
			}
			const r = i[e];
			r ? r.relationships = t : n.push({
				level: "warning",
				code: "orphan-relationships-part",
				message: `Relationship part ${u} has no owning package part.`,
				partPath: u
			});
		}
		let s = a.find((e) => "External" !== e.targetMode && e.type.endsWith("/officeDocument"))?.resolvedTarget;
		if (!s || !i[s]) {
			if (!i[yf]) throw new Error("DOCX package has no resolvable officeDocument relationship or word/document.xml fallback.");
			s = yf, n.push({
				level: "warning",
				code: "main-document-fallback",
				message: "The officeDocument relationship was absent or invalid; word/document.xml was used as a compatibility fallback."
			});
		}
		const l = {
			format: "docx",
			mainDocumentPart: s,
			contentTypes: o,
			rootRelationships: a,
			parts: i,
			...n.length > 0 ? { diagnostics: n } : {}
		}, c = Ti(l);
		return c.objects.length && (l.opaqueObjects = c.objects), c.diagnostics.length && (l.diagnostics = [...n, ...c.diagnostics]), l;
	}
	async function Ef(e, t) {
		const n = wl(e);
		n.size && (t.contentControlBindingBaseline = Object.fromEntries(Array.from(n, ([e, { value: t }]) => [e, t]))), n.size && (t.contentControlBindingSemanticBaseline = Object.fromEntries(Array.from(n, ([e, { wrapper: t, value: n }]) => [e, Js(t.sdtPr, n)])));
		const r = function(e) {
			const t = [];
			for (const n of vl(e).values()) {
				const r = n.wrapper.sdtPr.dataBinding, o = "repeatingSection" === n.wrapper.sdtPr.subtype?.kind ? null !== Ks(e.sourcePackage, r) : !!pl(e.sourcePackage, r);
				r && !o && t.push(_l("sdt-binding-unresolved", n, "the package XML target is missing, malformed, or outside the supported XPath subset."));
			}
			return t;
		}({
			...e,
			sourcePackage: t
		});
		r.length && (t.diagnostics ??= []).push(...r);
		try {
			t.rebuiltPartHashes = await vf(e, t);
		} catch (o) {
			(t.diagnostics ??= []).push({
				level: "warning",
				code: "rebuilt-baseline-unavailable",
				message: `The imported document could not be fingerprinted for granular source-part preservation: ${o instanceof Error ? o.message : String(o)}`
			});
		}
	}
	async function If(e, t) {
		await Ef(e, t), e.sourcePackage = t;
		const n = function(e, t) {
			const n = vl(e.document), r = /* @__PURE__ */ new Map();
			for (const i of n.values()) {
				const t = i.wrapper.sdtPr.dataBinding;
				if (!t) continue;
				const n = pl(e.document.sourcePackage, t);
				if (!n) continue;
				const o = r.get(n.targetKey) ?? {
					edits: [],
					unsupported: !1,
					control: i
				}, a = yl(i), s = Qs(i.wrapper.sdtPr, n.value);
				a && s ? xl(a) === s.display && JSON.stringify(i.wrapper.sdtPr) === JSON.stringify(s.properties) || o.edits.push({
					control: i,
					span: a,
					value: s.display,
					properties: s.properties
				}) : o.unsupported = !0, r.set(n.targetKey, o);
			}
			let o = e;
			for (const i of r.values()) {
				if (!i.edits.length) continue;
				if (i.unsupported || i.edits.some((e, t) => i.edits.some((n, r) => t !== r && e.span.paragraph === n.span.paragraph && e.span.start < n.span.end && n.span.start < e.span.end))) {
					t(_l("sdt-binding-refresh-unsupported", i.control, "the bound controls cannot be refreshed safely."));
					continue;
				}
				const e = Al(o, i.edits), r = Nl(n, vl(e.document));
				r ? t(_l("sdt-locked", r, "the bound value could not refresh locked content.")) : o = e;
			}
			return o;
		}(function(e, t) {
			let n = {
				...e,
				sections: e.sections && e.sections.length > 0 ? e.sections : [{
					id: "section:default",
					blocks: [Q("")],
					pageSettings: Oe(e)[0]?.pageSettings ?? ve
				}]
			}, r = qe(n);
			if (0 === r.length) {
				const e = Q(""), t = Oe(n), o = t[0];
				if (o) {
					const r = [...t];
					r[0] = {
						...o,
						blocks: [e, ...o.blocks]
					}, n = {
						...n,
						sections: r
					};
				}
				r = qe(n);
			}
			const o = void 0 !== t;
			let i = r[0], a = 0, s = "main";
			if (o) {
				i = r[Math.max(0, Math.min(t?.paragraphIndex ?? 0, r.length - 1))];
				const e = We(n, i.id);
				e && (a = e.sectionIndex, s = e.zone);
			} else {
				const e = Oe(n)[0], t = e?.blocks.flatMap(Be) ?? [];
				if (t.length > 0) i = t[0], s = "main", a = 0;
				else {
					const t = e?.header?.flatMap(Be) ?? [], n = e?.footer?.flatMap(Be) ?? [];
					t.length > 0 ? (i = t[0], s = "header") : n.length > 0 && (i = n[0], s = "footer"), a = 0;
				}
			}
			return {
				document: n,
				selection: gn(Ne(i, Math.max(0, Math.min(t?.offset ?? 0, Se(i))))),
				activeSectionIndex: a,
				activeZone: s
			};
		}(e), (e) => {
			(t.diagnostics ??= []).push(e);
		});
		Object.assign(e, n.document);
		const r = wl(e);
		return r.size && (t.contentControlBindingBaseline = Object.fromEntries(Array.from(r, ([e, { value: t }]) => [e, t])), t.contentControlBindingSemanticBaseline = Object.fromEntries(Array.from(r, ([e, { wrapper: t, value: n }]) => [e, Js(t.sdtPr, n)]))), e;
	}
	const Tf = "word/document.xml", Cf = {
		"/styles": "word/styles.xml",
		"/numbering": "word/numbering.xml",
		"/settings": "word/settings.xml",
		"/fontTable": "word/fontTable.xml",
		"/theme": "word/theme/theme1.xml",
		"/footnotes": "word/footnotes.xml",
		"/endnotes": "word/endnotes.xml",
		"/comments": "word/comments.xml",
		"/commentsExtended": "word/commentsExtended.xml",
		"/people": "word/people.xml",
		"/commentsIds": "word/commentsIds.xml",
		"/commentsExtensible": "word/commentsExtensible.xml"
	};
	function $f(e) {
		const t = e.lastIndexOf("/"), n = t >= 0 ? e.slice(0, t) : "", r = t >= 0 ? e.slice(t + 1) : e;
		return n ? `${n}/_rels/${r}.rels` : `_rels/${r}.rels`;
	}
	function Af(e, t, n) {
		"base64" === n.encoding ? e.file(t, n.data, { base64: !0 }) : e.file(t, n.data);
	}
	function _f(e) {
		return `word/__oasis_source__/${e}`;
	}
	function Pf(e) {
		return e ? e.map((e) => "External" !== e.targetMode && e.resolvedTarget ? {
			...e,
			target: `/${_f(e.resolvedTarget)}`,
			resolvedTarget: void 0
		} : e) : [];
	}
	function Rf(e) {
		for (const [t, n] of Object.entries(Cf)) if (e.type.endsWith(t)) return n;
	}
	async function Mf(e, t) {
		if (!function(e) {
			if (e.mainDocumentPart !== Tf) return !0;
			const t = e.parts[e.mainDocumentPart];
			return Boolean(t?.relationships?.some((e) => {
				const t = Rf(e);
				return Boolean(t && e.resolvedTarget && e.resolvedTarget !== t);
			}));
		}(t)) return e;
		const n = new w.default();
		for (const i of Object.values(t.parts)) Af(n, i.path, i);
		for (const i of Object.values(t.parts)) {
			if (i.path.endsWith(".rels") || "[Content_Types].xml" === i.path) continue;
			const e = _f(i.path);
			Af(n, e, i);
			const t = Pf(i.relationships);
			t.length > 0 && n.file($f(e), E(t));
		}
		const r = t.parts[t.mainDocumentPart];
		if (!r) throw new Error(`DOCX source package is missing its main part: ${t.mainDocumentPart}`);
		Af(n, Tf, r);
		const o = Pf(r.relationships);
		o.length > 0 && n.file($f(Tf), E(o));
		for (const i of r.relationships ?? []) {
			if ("External" === i.targetMode || !i.resolvedTarget) continue;
			const e = Rf(i), r = t.parts[i.resolvedTarget];
			if (!e || !r) continue;
			Af(n, e, r);
			const o = Pf(r.relationships);
			o.length > 0 && n.file($f(e), E(o));
		}
		return n.generateAsync({ type: "arraybuffer" });
	}
	function Df(e) {
		globalThis.postMessage(e);
	}
	globalThis.addEventListener("message", async (e) => {
		const t = e.data;
		if ("import-docx" === t?.type) try {
			const e = await Nf(t.buffer), r = await zs(await Mf(t.buffer, e), { onProgress: (e, n) => {
				Df({
					type: "progress",
					id: t.id,
					stage: e,
					progress: n
				});
			} });
			await If(r, e), Df({
				type: "done",
				id: t.id,
				document: r
			});
		} catch (n) {
			Df({
				type: "error",
				id: t.id,
				error: n instanceof Error ? n.message : String(n)
			});
		}
	});
})();
