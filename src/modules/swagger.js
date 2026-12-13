
import swaggerUi from 'swagger-ui-express';

import YAML from 'yaml';

import {Logger} from "../gameObject.js";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(__dirname, '../../');

let engine, logger;

function loadSwaggerDoc(lang) {
    const fileName = `swagger-${lang}.yml`;
    const clientPath = path.resolve(process.cwd(), fileName);
    const enginePath = path.resolve(packageRoot, fileName);

    if (fs.existsSync(clientPath)) {
        try {
            return YAML.parse(fs.readFileSync(clientPath, 'utf8'));
        } catch (err) {
            logger?.warn(`Failed to parse client swagger file at ${clientPath}, falling back to library file:`, err);
        }
    }

    if (fs.existsSync(enginePath)) {
        try {
            return YAML.parse(fs.readFileSync(enginePath, 'utf8'));
        } catch (err) {
            logger?.error(`Failed to load engine swagger documentation from ${enginePath}:`, err);
            return null;
        }
    }

    logger?.warn(`Swagger documentation file not found in client or library: ${fileName}`);
    return null;
}

export async function onInit(defaultEngine) {
    engine = defaultEngine;
    logger = engine.getComponent(Logger);
    
    const swaggerDocs = {};
    for (const lang of ['en', 'fr']) {
        const doc = loadSwaggerDoc(lang);
        if (doc) {
            swaggerDocs[lang] = doc;
        }
    }
    
    // Sers les assets de swagger-ui
    engine.use('/api-docs', swaggerUi.serve);
    
    // Route pour la langue par défaut (ex: /api-docs)
    engine.get('/api-docs', (req, res) => {
        const defaultDoc = swaggerDocs['en'] || Object.values(swaggerDocs)[0];
        if (!defaultDoc) {
            return res.status(404).send('Swagger documentation not found');
        }
        return swaggerUi.setup(defaultDoc)(req, res);
    });
    
    // Route pour une langue spécifique (ex: /api-docs/fr)
    engine.get('/api-docs/:lang', (req, res) => {
        const lang = req.params.lang;
    
        if (swaggerDocs[lang]) {
            return swaggerUi.setup(swaggerDocs[lang])(req, res);
        }

        if (lang !== 'en' && swaggerDocs['en']) {
            return res.redirect('/api-docs/en');
        }

        const fallbackDoc = Object.values(swaggerDocs)[0];
        if (fallbackDoc) {
            return swaggerUi.setup(fallbackDoc)(req, res);
        }

        return res.status(404).send('Swagger documentation not found');
    });
};
