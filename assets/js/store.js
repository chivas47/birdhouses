/* =========================================================
   store.js — all the bird house information.
   Kept in this browser only (localStorage). Photos live in
   photos.js (IndexedDB), referenced here by id.
   ========================================================= */
(function (global) {
  'use strict';

  var KEY = 'birdhouses.v1';
  var CONDITIONS = ['good', 'repair', 'broken', 'unknown'];
  /* entrance-hole sizes, in millimetres. The boxes are mostly built in two
     sizes, and several boxes can share a number, so the hole tells them apart.
     '' means "not known". */
  var HOLES = ['30', '40'];
  /* tree kinds to tap on, instead of typing one in */
  var TREES = ['oak', 'beech', 'pine', 'spruce', 'birch', 'lime', 'maple', 'ash',
               'apple', 'cherry', 'plum', 'pear', 'walnut', 'wall', 'other'];

  function cleanHole(v) {
    v = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    return v;
  }

  /* boxes written down before the hole size had its own place had it put
     in the notes ("30 mm", "40er Loch" …). Pick it up once, if the notes
     name exactly one of the two sizes; the notes themselves stay as they are. */
  function holeFromNotes(notes) {
    var found = {};
    String(notes || '').replace(/(^|[^0-9])(30|40)(?![0-9])/g, function (m, a, n) { found[n] = true; return m; });
    var k = Object.keys(found);
    return k.length === 1 ? k[0] : '';
  }

  var empty = function () {
    return {
      version: 1,
      houses: [],
      sightings: [],
      maintenance: [],
      history: [],                 /* what was changed on a bird house, and when */
      gallery: [],                 /* photos taken on a walk, no bird house yet */
      settings: { lang: null, textSize: 'normal', layer: 'streets', lastCenter: null }
    };
  };

  var data = empty();

  function uid() {
    if (global.crypto && global.crypto.randomUUID) return global.crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }

  function load() {
    try {
      var raw = global.localStorage.getItem(KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        data = Object.assign(empty(), parsed);
        data.settings = Object.assign(empty().settings, parsed.settings || {});
        if (!Array.isArray(data.gallery)) data.gallery = [];
        if (!Array.isArray(data.history)) data.history = [];
        var changed = false;
        data.houses.forEach(function (h) {
          if (h.hole === undefined) { h.hole = holeFromNotes(h.notes); changed = true; }
        });
        if (changed) save();
      }
    } catch (e) { data = empty(); }
    return data;
  }

  var saveFailed = false;
  function save() {
    try {
      global.localStorage.setItem(KEY, JSON.stringify(data));
      saveFailed = false;
      return true;
    } catch (e) {
      saveFailed = true;
      return false;
    }
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------------- houses ---------------- */

  function addHouse(o) {
    var h = {
      id: uid(),
      name: (o.name || '').trim(),
      lat: +o.lat,
      lng: +o.lng,
      tree: (o.tree || '').trim(),
      hole: cleanHole(o.hole),
      condition: CONDITIONS.indexOf(o.condition) >= 0 ? o.condition : 'unknown',
      placedOn: o.placedOn || todayISO(),
      notes: (o.notes || '').trim(),
      photos: (o.photos || []).slice(),
      createdAt: Date.now()
    };
    data.houses.push(h);
    save();
    return h;
  }

  function house(id) {
    for (var i = 0; i < data.houses.length; i++) if (data.houses[i].id === id) return data.houses[i];
    return null;
  }

  function updateHouse(id, patch) {
    var h = house(id);
    if (!h) return null;
    logChanges(h, patch);
    Object.keys(patch).forEach(function (k) { h[k] = patch[k]; });
    save();
    return h;
  }

  /* ---------------- history ----------------
     One entry per edit: { houseId, at, changes: [{ field, from, to }] }.
     Values are kept raw (codes, not words), so the history reads correctly
     in whichever language is on. Birds and jobs are not copied in here —
     they carry their own dates and are merged in when the history is shown. */

  var TRACKED = ['name', 'hole', 'tree', 'condition', 'placedOn', 'notes'];

  function addHistory(houseId, changes) {
    if (!changes.length) return;
    data.history.push({ id: uid(), houseId: houseId, at: Date.now(), changes: changes });
  }

  function logPhotos(houseId, field, n) {
    /* several photos taken in one go are one event, not ten */
    var last = data.history[data.history.length - 1];
    if (last && last.houseId === houseId && last.changes.length === 1 &&
        last.changes[0].field === field && Date.now() - last.at < 10 * 60 * 1000) {
      last.changes[0].to += n;
      last.at = Date.now();
    } else addHistory(houseId, [{ field: field, from: 0, to: n }]);
  }

  function logChanges(h, patch) {
    var changes = [];
    TRACKED.forEach(function (k) {
      if (patch[k] === undefined) return;
      var from = h[k] == null ? '' : h[k];
      if (from !== patch[k]) changes.push({ field: k, from: from, to: patch[k] });
    });
    if (patch.lat !== undefined &&
        (Math.abs(patch.lat - h.lat) > 1e-5 || Math.abs(patch.lng - h.lng) > 1e-5)) {
      changes.push({ field: 'place', from: { lat: h.lat, lng: h.lng }, to: { lat: patch.lat, lng: patch.lng } });
    }
    addHistory(h.id, changes);
    if (patch.photos) {
      var added = patch.photos.filter(function (p) { return h.photos.indexOf(p) < 0; }).length;
      var gone = h.photos.filter(function (p) { return patch.photos.indexOf(p) < 0; }).length;
      if (added) logPhotos(h.id, 'photoAdd', added);
      if (gone) logPhotos(h.id, 'photoDel', gone);
    }
  }

  function isoOf(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /* everything that ever happened to one bird house, newest first:
     { type: bird | gone | maint | edit | placed, date, at, item } */
  function historyFor(houseId) {
    var h = house(houseId), out = [];
    if (!h) return out;
    data.sightings.forEach(function (s) {
      if (s.houseId !== houseId) return;
      var month = s.year + '-' + pad(s.month), written = isoOf(s.createdAt);
      /* only the month is known, unless it was written down in that very month */
      out.push({ type: 'bird', date: written.slice(0, 7) === month ? written : month + '-01', at: s.createdAt, item: s });
      if (s.goneOn && !s.goneQuiet) out.push({ type: 'gone', date: s.goneOn, at: s.goneAt || s.createdAt, item: s });
    });
    data.maintenance.forEach(function (m) {
      if (m.houseId === houseId) out.push({ type: 'maint', date: m.date, at: m.createdAt, item: m });
    });
    data.history.forEach(function (e) {
      if (e.houseId === houseId) out.push({ type: 'edit', date: isoOf(e.at), at: e.at, item: e });
    });
    /* nothing above can come before the day it was put up on the same date */
    out.push({ type: 'placed', date: h.placedOn || isoOf(h.createdAt), at: 0, item: h });
    return out.sort(function (a, b) {
      return a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at;
    });
  }

  function removeHouse(id) {
    var h = house(id);
    var photoIds = h ? h.photos.slice() : [];
    data.sightings.filter(function (s) { return s.houseId === id && s.photo; })
      .forEach(function (s) { photoIds.push(s.photo); });
    data.maintenance.filter(function (m) { return m.houseId === id && m.photo; })
      .forEach(function (m) { photoIds.push(m.photo); });

    data.houses = data.houses.filter(function (x) { return x.id !== id; });
    data.sightings = data.sightings.filter(function (x) { return x.houseId !== id; });
    data.maintenance = data.maintenance.filter(function (x) { return x.houseId !== id; });
    data.history = data.history.filter(function (x) { return x.houseId !== id; });
    save();
    return photoIds;
  }

  /* ---------------- bird sightings ---------------- */

  function addSighting(o) {
    var s = {
      id: uid(),
      houseId: o.houseId,
      species: o.species,
      otherName: (o.otherName || '').trim(),
      year: +o.year,
      month: +o.month,               /* 1..12 */
      status: o.status || 'nesting', /* nesting | visiting | roosting */
      notes: (o.notes || '').trim(),
      createdAt: Date.now()
    };
    data.sightings.push(s);
    save();
    return s;
  }

  function removeSighting(id) {
    data.sightings = data.sightings.filter(function (x) { return x.id !== id; });
    save();
  }

  function sightingsFor(houseId) {
    return data.sightings
      .filter(function (s) { return s.houseId === houseId; })
      .sort(function (a, b) { return (b.year - a.year) || (b.month - a.month) || (b.createdAt - a.createdAt); });
  }

  /* Who is in the box right now — there can be several at once. A bird counts
     if it was nesting or sleeping there in the month it was written down (one
     filled in later is the past, not the present), has not been marked as gone,
     and is less than a year old. One entry per kind, with every record of it. */
  function speciesKey(s) { return s.species === 'other' ? 'other:' + (s.otherName || '').toLowerCase() : s.species; }

  function residents(houseId) {
    var now = new Date(), nowM = now.getFullYear() * 12 + now.getMonth();
    var map = {}, out = [];
    sightingsFor(houseId).forEach(function (s) {
      if (s.goneOn || s.status === 'visiting') return;
      var m = s.year * 12 + s.month - 1, c = new Date(s.createdAt);
      if (nowM - m >= 12 || m < c.getFullYear() * 12 + c.getMonth()) return;
      var k = speciesKey(s);
      if (!map[k]) { map[k] = { species: s.species, otherName: s.otherName, ids: [] }; out.push(map[k]); }
      map[k].ids.push(s.id);
      map[k].year = s.year; map[k].month = s.month;   /* ends on the earliest */
    });
    return out;
  }

  /* the bird has left: the sighting stays, with the day it ended */
  function markGone(ids) {
    var last = null;
    data.sightings.forEach(function (s) {
      if (ids.indexOf(s.id) < 0) return;
      /* several records of one bird leave once, so only one carries the event */
      if (!last || s.createdAt > last.createdAt) last = s;
    });
    data.sightings.forEach(function (s) {
      if (ids.indexOf(s.id) < 0) return;
      s.goneOn = todayISO();
      s.goneAt = Date.now();
      s.goneQuiet = s !== last;
    });
    save();
  }

  /* ---------------- maintenance ---------------- */

  function addMaintenance(o) {
    var m = {
      id: uid(),
      houseId: o.houseId,
      kind: o.kind || 'checked',   /* cleaned | repaired | replaced | checked */
      date: o.date || todayISO(),
      notes: (o.notes || '').trim(),
      createdAt: Date.now()
    };
    data.maintenance.push(m);
    var h = house(o.houseId);
    if (h && CONDITIONS.indexOf(o.condition) >= 0) {
      /* kept on the job itself, so the history shows one entry, not two */
      m.conditionFrom = h.condition;
      m.conditionTo = o.condition;
      h.condition = o.condition;
    }
    save();
    return m;
  }

  function removeMaintenance(id) {
    data.maintenance = data.maintenance.filter(function (x) { return x.id !== id; });
    save();
  }

  function maintenanceFor(houseId) {
    return data.maintenance
      .filter(function (m) { return m.houseId === houseId; })
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt; });
  }

  function lastMaintenance(houseId) {
    var list = maintenanceFor(houseId);
    return list.length ? list[0] : null;
  }

  /* ---------------- the photo shelf ----------------
     Photos taken out on a walk, before it is decided which bird house
     they belong to. Each entry is only the photo id and when it arrived;
     assigning one moves the id over into the bird house. */

  function addToGallery(photoId) {
    if (!photoId) return null;
    var g = { id: photoId, addedAt: Date.now() };
    data.gallery.push(g);
    save();
    return g;
  }

  /* newest first — the ones just taken are the ones being sorted out */
  function gallery() {
    return data.gallery.slice().sort(function (a, b) { return (b.addedAt || 0) - (a.addedAt || 0); });
  }

  function galleryIds() {
    return data.gallery.map(function (g) { return g.id; });
  }

  function removeFromGallery(photoId) {
    data.gallery = data.gallery.filter(function (g) { return g.id !== photoId; });
    save();
  }

  /* takes several ids off the shelf at once, e.g. when a photo from the
     shelf was used to start a whole new bird house */
  function detachFromGallery(ids) {
    var drop = {};
    (ids || []).forEach(function (id) { drop[id] = true; });
    data.gallery = data.gallery.filter(function (g) { return !drop[g.id]; });
    save();
  }

  function assignPhoto(photoId, houseId) {
    var h = house(houseId);
    if (!h) return null;
    if (h.photos.indexOf(photoId) < 0) { h.photos.push(photoId); logPhotos(houseId, 'photoAdd', 1); }
    data.gallery = data.gallery.filter(function (g) { return g.id !== photoId; });
    save();
    return h;
  }

  /* ---------------- numbers ---------------- */

  function years() {
    var set = {};
    data.sightings.forEach(function (s) { set[s.year] = true; });
    var out = Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
    var now = new Date().getFullYear();
    if (out.indexOf(now) < 0) out.unshift(now);
    return out;
  }

  var YEAR_MS = 365 * 24 * 60 * 60 * 1000;

  function needsAttention(h) {
    if (h.condition === 'broken' || h.condition === 'repair') return true;
    var last = lastMaintenance(h.id);
    var since = last ? Date.parse(last.date) : Date.parse(h.placedOn || '') || h.createdAt;
    if (!since) return false;
    return (Date.now() - since) > YEAR_MS;
  }

  function stats(year) {
    var thisYear = new Date().getFullYear();
    var sights = year === 'all' ? data.sightings
      : data.sightings.filter(function (s) { return s.year === year; });

    var byCondition = { good: 0, repair: 0, broken: 0, unknown: 0 };
    data.houses.forEach(function (h) {
      byCondition[h.condition] = (byCondition[h.condition] || 0) + 1;
    });

    var speciesMap = {};
    var byMonth = [0,0,0,0,0,0,0,0,0,0,0,0];
    var housesUsed = {};
    sights.forEach(function (s) {
      var key = s.species === 'other' && s.otherName ? 'other:' + s.otherName : s.species;
      if (!speciesMap[key]) speciesMap[key] = { key: key, species: s.species, label: s.otherName || '', count: 0, houses: {} };
      speciesMap[key].count++;
      speciesMap[key].houses[s.houseId] = true;
      if (s.month >= 1 && s.month <= 12) byMonth[s.month - 1]++;
      housesUsed[s.houseId] = true;
    });

    var species = Object.keys(speciesMap).map(function (k) {
      var e = speciesMap[k];
      return { key: k, species: e.species, label: e.label, count: e.count, houses: Object.keys(e.houses).length };
    }).sort(function (a, b) { return (b.houses - a.houses) || (b.count - a.count); });

    var cleanedYear = {};
    data.maintenance.forEach(function (m) {
      if ((m.kind === 'cleaned' || m.kind === 'replaced') && String(m.date).slice(0, 4) === String(thisYear)) {
        cleanedYear[m.houseId] = true;
      }
    });

    var attention = data.houses.filter(needsAttention);

    return {
      totalHouses: data.houses.length,
      byCondition: byCondition,
      housesWithBirds: Object.keys(housesUsed).length,
      cleanedThisYear: Object.keys(cleanedYear).length,
      species: species,
      byMonth: byMonth,
      totalSightings: sights.length,
      speciesCount: species.length,
      attention: attention
    };
  }

  /* ---------------- backup ---------------- */

  function exportData() { return JSON.parse(JSON.stringify(data)); }

  function importData(obj) {
    if (!obj || !Array.isArray(obj.houses)) throw new Error('bad file');
    data = Object.assign(empty(), {
      version: 1,
      houses: obj.houses || [],
      sightings: obj.sightings || [],
      maintenance: obj.maintenance || [],
      history: Array.isArray(obj.history) ? obj.history : [],
      gallery: Array.isArray(obj.gallery) ? obj.gallery : [],
      settings: Object.assign(empty().settings, obj.settings || {})
    });
    data.houses.forEach(function (h) { if (h.hole === undefined) h.hole = holeFromNotes(h.notes); });
    save();
  }

  function clearAll() { data = empty(); save(); }

  global.Store = {
    CONDITIONS: CONDITIONS, HOLES: HOLES, TREES: TREES, cleanHole: cleanHole,
    get data() { return data; },
    get settings() { return data.settings; },
    get saveFailed() { return saveFailed; },
    uid: uid, load: load, save: save, todayISO: todayISO,
    addHouse: addHouse, house: house, updateHouse: updateHouse, removeHouse: removeHouse,
    addSighting: addSighting, removeSighting: removeSighting, sightingsFor: sightingsFor,
    addMaintenance: addMaintenance, removeMaintenance: removeMaintenance,
    addToGallery: addToGallery, gallery: gallery, galleryIds: galleryIds,
    removeFromGallery: removeFromGallery, detachFromGallery: detachFromGallery,
    assignPhoto: assignPhoto,
    residents: residents, markGone: markGone, historyFor: historyFor,
    maintenanceFor: maintenanceFor, lastMaintenance: lastMaintenance,
    needsAttention: needsAttention, years: years, stats: stats,
    exportData: exportData, importData: importData, clearAll: clearAll
  };
})(window);
