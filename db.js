const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const PIGEONS_FILE = path.join(DATA_DIR, 'pigeons.json');
const TRACKS_DIR = path.join(DATA_DIR, 'tracks');
const ROUTES_DIR = path.join(DATA_DIR, 'routes');

function init() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(TRACKS_DIR)) {
        fs.mkdirSync(TRACKS_DIR, { recursive: true });
    }
    if (!fs.existsSync(ROUTES_DIR)) {
        fs.mkdirSync(ROUTES_DIR, { recursive: true });
    }
    if (!fs.existsSync(PIGEONS_FILE)) {
        fs.writeFileSync(PIGEONS_FILE, JSON.stringify([], null, 2));
    }
}

function readPigeons() {
    const data = fs.readFileSync(PIGEONS_FILE, 'utf-8');
    return JSON.parse(data);
}

function writePigeons(pigeons) {
    fs.writeFileSync(PIGEONS_FILE, JSON.stringify(pigeons, null, 2));
}

function getPigeons() {
    return readPigeons();
}

function getPigeonById(id) {
    const pigeons = readPigeons();
    return pigeons.find(p => p.id === id) || null;
}

function addPigeon(pigeon) {
    const pigeons = readPigeons();
    const id = Date.now().toString();
    const newPigeon = { id, ...pigeon, createdAt: new Date().toISOString() };
    pigeons.push(newPigeon);
    writePigeons(pigeons);
    return newPigeon;
}

function deletePigeon(id) {
    const pigeons = readPigeons();
    const index = pigeons.findIndex(p => p.id === id);
    if (index === -1) return false;
    pigeons.splice(index, 1);
    writePigeons(pigeons);
    const trackFile = path.join(TRACKS_DIR, `${id}.json`);
    if (fs.existsSync(trackFile)) {
        fs.unlinkSync(trackFile);
    }
    const routeFile = path.join(ROUTES_DIR, `${id}.json`);
    if (fs.existsSync(routeFile)) {
        fs.unlinkSync(routeFile);
    }
    return true;
}

function saveTrack(pigeonId, trackPoints) {
    const trackFile = path.join(TRACKS_DIR, `${pigeonId}.json`);
    fs.writeFileSync(trackFile, JSON.stringify(trackPoints, null, 2));
}

function getTrack(pigeonId) {
    const trackFile = path.join(TRACKS_DIR, `${pigeonId}.json`);
    if (!fs.existsSync(trackFile)) return [];
    const data = fs.readFileSync(trackFile, 'utf-8');
    return JSON.parse(data);
}

function saveRoute(pigeonId, routePoints) {
    const routeFile = path.join(ROUTES_DIR, `${pigeonId}.json`);
    fs.writeFileSync(routeFile, JSON.stringify(routePoints, null, 2));
}

function getRoute(pigeonId) {
    const routeFile = path.join(ROUTES_DIR, `${pigeonId}.json`);
    if (!fs.existsSync(routeFile)) return null;
    const data = fs.readFileSync(routeFile, 'utf-8');
    return JSON.parse(data);
}

function hasRoute(pigeonId) {
    const routeFile = path.join(ROUTES_DIR, `${pigeonId}.json`);
    return fs.existsSync(routeFile);
}

module.exports = {
    init,
    getPigeons,
    getPigeonById,
    addPigeon,
    deletePigeon,
    saveTrack,
    getTrack,
    saveRoute,
    getRoute,
    hasRoute
};