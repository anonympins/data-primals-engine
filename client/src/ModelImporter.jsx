import React, { useState } from 'react';
import { useModelContext } from './contexts/ModelContext.jsx';
import { useAuthContext } from './contexts/AuthContext.jsx';
import { Trans, useTranslation } from '../../src/i18n.js';
import { FaArrowDown, FaInfo } from 'react-icons/fa';
import { CheckboxField } from './Field.jsx';
import Button from './Button.jsx';
import { metaModels } from './constants.js';
import { defaultModels } from '../../src/defaultModels.js';


const ModelImporter = ({ onImport }) => {

    const { models } = useModelContext();
    const { me } = useAuthContext();
    const { t } = useTranslation();

    const categories = { ...metaModels };
    const mappedModels = new Set(Object.values(metaModels).flatMap(mm => mm.load || []));
    const unmapped = Object.keys(defaultModels).filter(name => !mappedModels.has(name));
    if (unmapped.length > 0) {
        categories['other'] = { load: unmapped };
    }

    const [selectedModels, setSelectedModels] = useState([]);
    const [expandedCategories, setExpandedCategories] = useState([]);

    const toggleCategory = (category) => {
        setExpandedCategories(prev =>
            prev.includes(category)
                ? prev.filter(cat => cat !== category)
                : [...prev, category]
        );
    };
    return <>
        <h2>{t('btns.importModels', 'Importer un modèle')}</h2>
        <div className="models-import">
            <div className="msg msg-info">
                <FaInfo/>
                <Trans i18nKey="modelimporter.info">
                    Importez des modèles dans votre base de donnée pour générer rapidement votre API
                    ou étendre ceux-ci.
                </Trans>
            </div>
            {Object.keys(categories).map(metaModel => {
                const mods = categories[metaModel]['load'] || [];
                const availableMods = mods
                    .map(m => models.find(f => f.name === m) || defaultModels[m])
                    .filter(model => {
                        if (!model) {
                            return false;
                        }
                        return !models.some(existing => existing.name === model.name && existing._user === me?.username);
                    });

                if (availableMods.length === 0) return null;

                const isExpanded = expandedCategories.includes(metaModel);

                return (
                    <React.Fragment key={metaModel}>
                    <h2
                        className="shadow flex"
                        style={{ cursor: 'pointer', userSelect: 'none' }}
                        onClick={() => toggleCategory(metaModel)}
                    >
                        <div className="flex-1">{t(`metamodel_${metaModel}`, metaModel)}</div>
                        <FaArrowDown style={{ opacity: 0.2, transform: isExpanded ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}/>
                    </h2>
                    {isExpanded && (
                    <div className="list">
                        {availableMods.map(model => {
                            return (
                                <ModelImporterItem
                                    key={model.name}
                                    model={model}
                                    onUnselect={(unselectedModel) => {
                                        setSelectedModels(prev => prev.filter(f => f.name !== unselectedModel.name));
                                    }}
                                    onSelect={(selectedModel) => {
                                        if (!selectedModels.find(f => f.name === selectedModel.name)) {
                                            if (typeof gtag === 'function') {
                                                gtag('event', 'select_content', {
                                                    content_type: 'import_model',
                                                    content_id: selectedModel.name
                                                });
                                            }

                                            const rec = [];
                                            const addRequiredMods = (currentModel) => {
                                                let required = [];
                                                (currentModel.fields || []).forEach(field => {
                                                    if (field.type === 'relation' && field.relation) {
                                                        const relMod = models.find(f => f.name === field.relation) || defaultModels[field.relation];
                                                        if (!relMod) return;
                                                        if (models.some(existing => existing._user === me?.username && existing.name === relMod.name)) return;
                                                        if (!rec.includes(relMod.name)) {
                                                            required.push(relMod);
                                                            rec.push(relMod.name);
                                                            required = required.concat(addRequiredMods(relMod));
                                                        }
                                                    }
                                                });
                                                return [...new Set(required)];
                                            };

                                            const allMods = [selectedModel, ...addRequiredMods(selectedModel)];
                                            setSelectedModels(prev => [...new Set([...prev, ...allMods])]);
                                        }
                                    }}
                                    selected={selectedModels.some(f => f.name === model.name)}
                                />
                            );
                        })}
                    </div>
                    )}
                    </React.Fragment>
                );
            })}
        </div>
        <div className="flex actions">
            <Button onClick={() => {
                onImport(selectedModels);
            }}>Importer les modèles ( {selectedModels.length} )</Button>
        </div>
    </>
}

const ModelImporterItem = ({ model, onUnselect, onSelect, selected }) => {
    const { t } = useTranslation();

    if (!model) return null;

    const deps = [...new Set((model.fields || [])
        .filter(f => f.type === 'relation' && f.relation !== model?.name)
        .map(f => t(`model_${f.relation}`, f.relation)))];

    const handleToggle = () => {
        if (selected) {
            onUnselect(model);
        } else {
            onSelect(model);
        }
    };

    return (
        <div
            className={`model-importer-item ${selected ? 'active' : ''}`}
            onClick={(e) => {
                if (e.target.tagName !== 'INPUT') {
                    handleToggle();
                }
            }}
        >
            <CheckboxField
                checked={selected}
                onChange={handleToggle}
                label={t(`model_${model.name}`, model.name)}
            />
        <ul>
            <li>{t(`model_description_${model.name}`, model.description)}</li>
            {deps.length > 0 &&<li> <><Trans i18nKey="modelimporter.requires">Requiert : </Trans> {deps.join(', ')}</></li>}
        </ul>
    </div>);
}


export { ModelImporter, ModelImporterItem };