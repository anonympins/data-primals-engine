import React, {forwardRef, useCallback, useEffect, useMemo, useReducer, useRef, useState} from 'react';

import {FaUndo, FaRedo, FaSitemap, FaWrench} from 'react-icons/fa';
import "./App.scss";
import {useMutation, useQuery, useQueryClient} from "react-query";
import ModelCreator from "./ModelCreator.jsx";
import {useModelContext} from "./contexts/ModelContext.jsx";
import {Dialog, DialogProvider} from "./Dialog.jsx";
import {Pagination} from "./Pagination.jsx";
import {Event} from "../../src/events.js";

import {
    FaBook,
    FaBoxOpen, FaDatabase, FaProjectDiagram,
    FaLayerGroup, FaChevronDown,
    FaEye, FaFileImport,
    FaFilter, FaInfo, FaPlus,
} from "react-icons/fa";
import {getDefaultForType, getUserHash, getUserId} from "../../src/data.js";
import {Trans, useTranslation} from "react-i18next";

import {getObjectHash, isLightColor} from "../../src/core.js";
import Button from "./Button.jsx";
import {useAuthContext} from "./contexts/AuthContext.jsx";
import APIInfo from "./APIInfo.jsx";
import {useNotificationContext} from "./NotificationProvider.jsx";
import {ModelImporter} from "./ModelImporter.jsx";
import {DataTable} from "./DataTable.jsx";
import {ModelList} from "./ModelList.jsx";
import {DataEditor} from "./DataEditor.jsx";
import TourSpotlight from "./TourSpotlight.jsx";
import useLocalStorage from "./hooks/useLocalStorage.js";
import {useUI} from "./contexts/UIContext.jsx";
import {useTutorials} from "./hooks/useTutorials.jsx";
import ViewSwitcher from "./ViewSwitcher.jsx";
import KanbanConfigModal from "./KanbanConfigModal.jsx";
import CalendarConfigModal from "./CalendarConfigModal.jsx";
import KanbanView from "./KanbanView.jsx";
import CalendarView from "./CalendarView.jsx";
import {useLocation, useParams, useSearchParams} from "react-router-dom";
import { useNavigate } from "react-router-dom";
import {Tooltip} from "react-tooltip";
import PackGallery from "./PackGallery.jsx";
import TutorialsMenu from "./TutorialsMenu.jsx";
import {FaBookAtlas} from "react-icons/fa6";
import {AssistantChat, NotificationList} from "../index.js";
import {createDeleteCommand, createInsertCommand, createUpdateCommand, useCommand} from './contexts/CommandContext.jsx';

import "./DataLayout.scss"
import S3ConfigDialog from "./S3ConfigDialog.jsx";
import WorkflowEditor from "./WorkflowEditor.jsx";

const NotConfiguredPlaceholder = ({ type, onConfigure }) => (
    <div className="p-4 border border-dashed rounded-md mt-4 text-center bg-gray-50">
        <h4><Trans i18nKey="dataview.notConfiguredTitle" values={{ type }}>Vue {{type}} non configurée</Trans></h4>
        <p className="text-sm text-gray-600"><Trans i18nKey="dataview.notConfiguredText">Veuillez configurer cette vue pour l'utiliser.</Trans></p>
        <Button onClick={onConfigure} className="mt-2">
            <Trans i18nKey="dataview.configureButton" values={{ type }}>Configurer {{type}}</Trans>
        </Button>
    </div>
);

const WorkflowSelectorModal = ({ onClose, onSelectWorkflow }) => {
    const { t } = useTranslation();
    const { me } = useAuthContext();
    const { data: activeWorkflows, isLoading } = useQuery(
        'activeWorkflowsList',
        () => fetch('/api/data/search?_user='+me.username, {
            method: 'POST',
            credentials: "include",
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: 'workflow',
                sort: 'name:asc',limit: 5
            })
        }).then(res => res.json()),
        {
            select: (data) => data?.data || []
        }
    );

    return (
        <Dialog title={t('workflow.select.title', 'Sélectionner un workflow')} isClosable={true} onClose={onClose}>
            {isLoading && <p>{t('loading', 'Chargement...')}</p>}
            {!isLoading && (!activeWorkflows || activeWorkflows.length === 0) && (
                <p>{t('workflow.select.noActive', 'Aucun workflow actif trouvé.')}</p>
            )}
            <ul className="workflow-selector-list">
                {activeWorkflows?.map(wf => (
                    <li key={wf._id} onClick={() => onSelectWorkflow(wf._id)}>
                        <FaSitemap />
                        <span className="font-bold">{wf.name.value}</span>
                        <span className="text-sm text-gray-500 ml-2">{wf.description}</span>
                    </li>
                ))}
            </ul>
        </Dialog>
    );
};

function DataLayout({refreshUI}, ref) {
    const [ searchParams, setSearchParams ] = useSearchParams();
    const [viewSettings, setViewSettings] = useLocalStorage('viewSettings', {});

    const [isCalendarModalOpen, setCalendarModalOpen] = useState(false);
    const [isKanbanModalOpen, setKanbanModalOpen] = useState(false);
    const [isWorkflowListModalOpen, setWorkflowListModalOpen] = useState(false);
    const [isS3ConfigOpen, setS3ConfigOpen] = useState(false);

    const [showArchived, setShowArchived] = useState(false);
    const [showPackGallery, setShowPackGallery] = useState(false); 
    const [checkedItems, setCheckedItems] = useState([]);

    const { addCommand, undo, redo, canUndo, canRedo, setManagerContext } = useCommand();
    const { triggerTutorialCheck } = useTutorials();
    const { t, i18n } = useTranslation(); 
    const { me } = useAuthContext();
    const { addNotification } = useNotificationContext();

    // Informe le CommandManager de la fonction setCheckedItems actuelle.
    useEffect(() => {
        if (setManagerContext) {
            setManagerContext({ setCheckedItems });
        }
    }, [setManagerContext, setCheckedItems]);

    const lang = (i18n.resolvedLanguage || i18n.language).split(/[-_]/)?.[0];

    // Stocke la vue sélectionnée pour chaque modèle. Ex: { "contacts": "calendar", "tasks": "kanban" }
    const [viewsByModel, setViewsByModel] = useLocalStorage('dataLayout_viewsByModel', {});

    const [filterValues, setFilterValues] = useState({});
    const [selectedEnvs, setSelectedEnvs] = useState([]);
    const [isEnvDropdownOpen, setEnvDropdownOpen] = useState(false);
    const envDropdownContainerRef = useRef(null);
    const { dataByModel, paginatedDataByModel,
        setRelationFilters, setSelectedModel, selectedModel,
        setFilteredDatasToLoad,
        setRelationIds,
        setOnSuccessCallbacks,
        datasToLoad,
        setDatasToLoad,page, setPage, countByModel, relationIds,
        pagedFilters, pagedSort,
        setPagedFilters,
        elementsPerPage,
        setRelations,
        generatedModels,
        models
    } = useModelContext(); // Utilisez le contexte

    // Récupération dynamique des environnements configurés dans la base
    const { data: customEnvs } = useQuery(
        ['environmentsList', me?.username],
        () => fetch('/api/data/search?_user=' + encodeURIComponent(getUserId(me)), {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: 'environment', limit: 20 })
        }).then(res => res.json()),
        {
            select: (res) => res?.data || [],
            enabled: !!me
        }
    );

    const availableEnvironments = useMemo(() => {
        const defaults = [
            { name: 'production', color: '#16a34a' },
            { name: 'staging', color: '#f59e0b' },
            { name: 'development', color: '#2563eb' },
            { name: 'test', color: '#9333ea' }
        ];
        if (!customEnvs || customEnvs.length === 0) return defaults;
        const envMap = new Map();
        [...defaults, ...customEnvs].forEach(e => envMap.set(e.name, { name: e.name, color: e.color || '#64748b' }));
        return Array.from(envMap.values());
    }, [customEnvs]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (envDropdownContainerRef.current && !envDropdownContainerRef.current.contains(event.target)) {
                setEnvDropdownOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // New query to fetch archived data when `showArchived` is true
    const { data: archivedData, isLoading: isLoadingArchived } = useQuery(
        ['archiveData', selectedModel?.name, pagedFilters],
        async () => {
            const response = await fetch('/api/archive/search', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: selectedModel.name,
                    filter: pagedFilters[selectedModel.name] || {}
                }),
            });
            if (!response.ok) throw new Error('Failed to fetch archived data');
            const result = await response.json();
            return result.data || [];
        },
        { enabled: !!selectedModel && showArchived }
    );

    const [isS3Configured, setIsS3Configured] = useState(false);
    useQuery(
        's3ConfigCheck',
        () => fetch('/api/data/search', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: 'env',
                filter: { "name": "S3_BUCKET_NAME" },
                limit: 1
            })
        }).then(res => res.json()),
        { onSuccess: (data) => setIsS3Configured(data?.data?.length > 0 && !!data.data[0].value) }
    );

    const queryClient = useQueryClient();

    const isDataLoaded = true;

    const [refreshTime, setRefreshTime] = useState(0);
    const [formData, setFormData] = useState({});
    const [recordToEdit, setRecordToEdit] = useState(null); // New state for record to edit

    const mainPartRef = useRef();
    const modelCreatorRef = useRef();
    const dataEditorRef = useRef(null);

    const [tutorialDialogVisible, setTutorialDialogVisible] = useState(false);
    const [importModalVisible, setImportModalVisible] = useState(false);
    const [editionMode, setEditionMode] = useState(false);
    const [showDataEditor, setDataEditorVisible] = useState(false);
    const [showAPIInfo, setAPIInfoVisible] = useState(false);
    const nav = useNavigate();
    const mod = searchParams.get('model');


    // --- AJOUT : Récupérer le paramètre de l'URL pour l'édition de workflow ---
    const workflowToEditId = searchParams.get('edit-workflow');

    useEffect(() =>{
        if (selectedModel?.name) {
            nav('/user/' + getUserHash(me) + '/?model=' + selectedModel?.name);
        }
    }, [selectedModel?.name])


    useEffect(() => {
        setSelectedModel(null)
        setDataEditorVisible(false);
        setAPIInfoVisible(false);
        setEditionMode(true);
    }, []);

    // La vue courante est dérivée du modèle sélectionné et des préférences stockées.
    const currentView = useMemo(() => {
        if (!selectedModel) return 'table';
        return viewsByModel[selectedModel.name] || 'table';
    }, [selectedModel, viewsByModel]);

    // Met à jour la vue pour le modèle actuellement sélectionné.
    const setCurrentView = (viewName) => {
        if (!selectedModel) return;
        setViewsByModel(prev => ({
            ...prev,
            [selectedModel.name]: viewName,
        }));
    };

    // --- MODIFICATION : Logique de changement de vue mise à jour ---
    const handleSwitchView = (viewName) => {
        if (viewName === 'table') {
            setCurrentView('table');
            return;
        }

        if (!selectedModel) {
            addNotification({ title: t('datalayout.selectModelFirst', 'Veuillez d\'abord sélectionner un modèle.'), status: 'warning' });
            return;
        }

        const modelSettings = viewSettings[selectedModel.name] || {};

        if (viewName === 'calendar') {
            if (modelSettings.calendar?.titleField && modelSettings.calendar?.startField && modelSettings.calendar?.endField) {
                setCurrentView('calendar');
            } else {
                setCalendarModalOpen(true);
            }
        } else if (viewName === 'kanban') {
            if (modelSettings.kanban?.groupByField) {
                setCurrentView('kanban');
            } else {
                setKanbanModalOpen(true);
            }
        }
    };

    // --- MODIFICATION : Sauvegarde dans localStorage ---
    const handleSaveCalendarConfig = (config) => {
        if (!selectedModel) return;
        const isConfigValid = config && config.titleField && config.startField && config.endField;

        if (isConfigValid) {
            setViewSettings(prev => ({
                ...prev,
                [selectedModel.name]: {
                    ...(prev[selectedModel.name] || {}),
                    calendar: config,
                },
            }));
            setCalendarModalOpen(false);
            setCurrentView('calendar');
        } else {
            // Si la configuration n'est pas valide, afficher une notification et garder la modale ouverte
            addNotification({
                title: t('datalayout.invalidConfigTitle', 'Configuration invalide'),
                message: t('datalayout.invalidConfigMessage', 'Veuillez vous assurer que les champs pour le titre, la date de début et la date de fin sont tous sélectionnés.'),
                status: 'error'
            });
        }
    };

    const handleSaveKanbanConfig = (config) => {
        if (!selectedModel) return;
        setViewSettings(prev => ({
            ...prev,
            [selectedModel.name]: {
                ...(prev[selectedModel.name] || {}),
                kanban: config,
            },
        }));
        setKanbanModalOpen(false);
        setCurrentView('kanban');
    };

    // --- MODIFICATION : Dérive les settings du modèle courant depuis l'at global ---
    const currentModelViewSettings = useMemo(() => {
        if (!selectedModel) return {};
        return viewSettings[selectedModel.name] || {};
    }, [viewSettings, selectedModel]);

    // --- AJOUT : Logique de rendu de la vue courante ---
    const renderCurrentView = () => {
        if (!selectedModel) return null;

        switch (currentView) {
            case 'calendar':
                return configuredViews.calendar
                    ? <CalendarView settings={currentModelViewSettings.calendar} onEditData={(model, data) => handleAddData(model,data)} model={selectedModel} />
                    : <NotConfiguredPlaceholder type="calendar" onConfigure={() => setCalendarModalOpen(true)} />;
            case 'kanban':
                return configuredViews.kanban
                    ? <KanbanView settings={currentModelViewSettings.kanban} model={selectedModel} />
                    : <NotConfiguredPlaceholder type="kanban" onConfigure={() => setKanbanModalOpen(true)} />;
            case 'workflow':
                return workflowToEditId
                    ? <WorkflowEditor workflowId={workflowToEditId} />
                    : <NotConfiguredPlaceholder type="kanban" onConfigure={() => setKanbanModalOpen(true)} />;
            case 'table':
            default:
                // Le DataTable existant est retourné par défaut
                return <DataTable
                    checkedItems={checkedItems}
                    setCheckedItems={setCheckedItems}
                    filterValues={filterValues}
                    setFilterValues={setFilterValues}
                    model={selectedModel}
                    onAddData={(model) => {
                        handleAddData(model);
                        setTimeout(() => {
                            dataEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 100);
                    }}
                    onDuplicateData={(data) => {
                        handleAddData(selectedModel, data);
                        setTimeout(() => {
                            dataEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 100);
                    }}
                    onEdit={(item) => {
                        setRecordToEdit(item);
                        setFormData(item);
                        setDataEditorVisible(true);
                        setTimeout(() => {
                            dataEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 100);
                    }}
                    onDeleteItem={handleSingleItemDeletion}
                    // Pass archive-related props
                    onLoadFromArchive={() => setShowArchived(true)}
                    isS3Configured={isS3Configured}
                    isArchiveLoading={isLoadingArchived}
                    archivedData={archivedData}
                    queryClient={queryClient}
                    availableEnvironments={availableEnvironments}
                    selectedEnvs={selectedEnvs}
                    onToggleEnv={handleToggleEnv}
                />
        }
    };

    const handleModelSelect = (model) => {
        setRelationFilters({});
        setCheckedItems([])
        setFilterValues({});

        if (!model) {
            setSelectedModel(null);
            return;
        }

        // Maintient la vue actuelle si elle est configurée pour le nouveau modèle, sinon revient à la vue "table"
        const modelSettings = viewSettings[model.name] || {};
        if( currentView === 'workflow') {
            setCurrentView('table')
        }else if (currentView === 'calendar' && (!modelSettings.calendar?.titleField || !modelSettings.calendar?.startField || !modelSettings.calendar?.endField)) {
            setCurrentView('table');
        } else if (currentView === 'kanban' && !modelSettings.kanban?.groupByField) {
            setCurrentView('table');
        }
        const dt = [];
        const t = [...model.fields].reduce((acc, field, index) => {
            if (field.type === "relation") {
                dt.push(field.relation);
                acc[field.name] = dataByModel[field.relation]?.length > 0 ? dataByModel[field.relation][0]._id : null;
            } else {
                acc[field.name] = getDefaultForType(field);
            }
            return acc;
        }, {});
        setPage(1);
        setFormData(t);
        setFilteredDatasToLoad([model.name]);

        setRecordToEdit(null); // Clear record to edit when model changes

        let tl = [];
        model.fields.forEach(field => {
            if (field.type === 'relation') {
                if (!tl.includes(field.relation))
                    tl.push(field.relation);
            }
        });
        setDatasToLoad(tl);

        const cb = ({data}) => {

            updateRelationIds(model, data);

            if( datasToLoad.length === 0 ) {
                model.fields.forEach(field => {
                    if (field.type === 'relation') {
                        if (!tl.includes(field.relation))
                            tl.push(field.relation);
                    }
                });
                setDatasToLoad(tl);
            }
        };
        // add new data
        setOnSuccessCallbacks(cbs => {
            const c = {...cbs};
            if( !c['api/data/' + model.name + '/paged'])
                c['api/data/' + model.name + '/paged'] = {};
            c['api/data/' + model.name + '/paged'][model.name] = cb;
            return c;
        })
        setSelectedModel(model);

        gtag("event", "select_content", {
            content_type: "model",
            content_id: model.name
        });
        //queryClient.invalidateQueries(['api/data', model.name, 'page', page]);
    }

    const insertOrUpdateApiCall = useCallback((variables) => {
        const { record, apiCallParams: { formData, formRef } } = variables;
        const method = record ? 'PUT' : 'POST'; // Determine method based on record
        const url = record ? `/api/data/${record._id}` : `/api/data`; // Determine URL

        try {
            const formElement = formRef?.current; // Utilisation de l'optional chaining
            const fd = new FormData();

            let obj = {};
            for (const key in formData) {
                if (formData[key] !== undefined)
                    obj[key] = formData[key];
            }
            if (formElement) {
                Array.from(formElement.querySelectorAll('.field-file input[data-field]')).forEach(input => {
                    const fieldName = input.dataset['field'];
                    for (let x = 0; x < input.files.length; x++) {
                        fd.append(`${fieldName}[${x}]`, input.files[x]);
                    }
                    obj[fieldName] = null;
                });
            }
            fd.append("_data", JSON.stringify({...obj, _hash: undefined, _id: undefined}));
            fd.append('model', selectedModel.name);

            ///fd.append("files", fd2);
            return fetch(`${url}?lang=${lang}&_user=${encodeURIComponent(getUserId(me))}`, {
                method,
                body: fd,
                credentials: "include",
            }).then(e => e.json());
        } catch (error) {
            console.error('Erreur lors de l\'enregistrement des données:', error);
            throw error; // Propage l'erreur pour que le CommandManager la gère
        }
    }, [lang, me, selectedModel]);

    const handleToggleEnv = (envName) => {
        const updated = selectedEnvs.includes(envName)
            ? selectedEnvs.filter(e => e !== envName)
            : [...selectedEnvs, envName];
        setSelectedEnvs(updated);
        if (selectedModel?.name) {
            setPagedFilters(prev => {
                const nextModelFilters = { ...(prev[selectedModel.name] || {}) };
                if (updated.length === 0) {
                    delete nextModelFilters._env;
                } else if (updated.length === 1) {
                    nextModelFilters._env = updated[0];
                } else {
                    nextModelFilters._env = { $in: updated };
                }
                return {
                    ...prev,
                    [selectedModel.name]: nextModelFilters
                };
            });
            setPage(1);
            queryClient.invalidateQueries(['api/data', selectedModel.name]);
        }
    };

    // La mutation react-query qui gère l'appel API et la logique post-succès.
    const { mutate: insertOrUpdateMutation, isLoading } = useMutation(insertOrUpdateApiCall, {
        onSuccess: (response, d) => {
            const { record, apiCallParams, originalData, formData } = d;
            if (!response.success) {
                addNotification({ title: t('command.error.execute', 'Erreur d\'exécution'), message: response.error, status: 'error' });
                return;
            }

            let command;
            if (record) { // C'était une mise à jour
                // --- CORRECTION : Passer l'état complet avant et après ---
                // 'before' doit contenir les données originales (record)
                // 'after' doit contenir les nouvelles données du formulaire (formData)
                const commandContext = {
                    before: { formRef: apiCallParams.formRef, record: originalData, formData: originalData, updateApiCall: insertOrUpdateApiCall },
                    // --- CORRECTION CLÉ ---
                    // La structure de `after` doit correspondre à ce que la mutation attend.
                    // La mutation attend un objet avec `record`, `apiCallParams`, et `originalData`.
                    // Pour un "redo", `originalData` est l'état *après* la première modification.
                    after: {
                        formData: formData,
                        record: record, // Le document mis à jour devient le "record" pour le redo.
                        originalData: record, // Les données originales pour un "undo" du redo.
                        // apiCallParams contient les données du formulaire et la référence.
                        apiCallParams: { formRef: apiCallParams.formRef, record: response.data, formData: response.data },
                        updateApiCall: insertOrUpdateApiCall
                    }
                };
                console.log({commandContext})
                command = createUpdateCommand(selectedModel.name, commandContext);
            } else { // C'était une insertion
                // --- CORRECTION : Assurer que le contexte est complet pour l'insertion ---
                // 'before' est vide car il n'y avait rien avant.
                // 'after' doit contenir les données complètes retournées par le serveur (incluant _id, _hash, etc.)
                const commandContext = {
                    before: { ...apiCallParams, formData: {} }, // L'état avant l'insertion est un objet vide
                    // --- CORRECTION ---
                    after: { ...apiCallParams, record: response.data, formData: response.data }
                };
                command = createInsertCommand(selectedModel.name, commandContext, insertOrUpdateApiCall, deleteApiCall, response.data);
            }
            addCommand(command); // On ajoute la commande à l'historique SEULEMENT si l'appel API a réussi.
            addNotification({ title: command.successMessage, status: 'completed' });
            queryClient.invalidateQueries(['api/data', selectedModel.name]);
        },
        onError: (error) => {
            addNotification({ title: t('command.error.execute', 'Erreur d\'exécution'), message: error.message, status: 'error' });
        }
    });

    const handleFormSubmit = async (formData, record, formRef) => { // Add record parameter
        let command;
        const apiCallParams = { formData, record, formRef };
        if (record) {
            // C'est une mise à jour
            insertOrUpdateMutation({ record, formData: formData, apiCallParams, originalData: record });
        } else {
            // C'est une insertion
            insertOrUpdateMutation({ record: null, apiCallParams, originalData: formData });
        }
    };

    const updateRelationIds = (model, data) => {
        const r = {...relationIds};
        let datas = !Array.isArray(data) ? [data] : data;
        model.fields.forEach(field => {
            if( field.type !== "relation")
                return;
            datas.forEach(d => {
                const value = d[field.name];
                if (field.multiple && Array.isArray(value)) {
                    for (let i = 0; i < value.length; i++) {
                        if (!r[field.relation]){
                            r[field.relation] = [];
                        }
                        if (!r[field.relation].includes(value[i])) {
                            r[field.relation].push(value[i]);
                        }
                    }
                } else if (!field.multiple && value) {
                    if (!r[field.relation]){
                        r[field.relation] = [];
                    }
                    if (!r[field.relation].includes(value)) {
                        r[field.relation].push(value);
                    }
                }
            });
        });
        setRelationIds(r);
        queryClient.invalidateQueries(['api/data', model.name, r]);
    }

    const deleteApiCall = useCallback((itemsToDelete) => {
        const ids = (Array.isArray(itemsToDelete) ? itemsToDelete : [itemsToDelete]).map(m => m._id).join(',');
        return fetch(`/api/data/${ids}?lang=${lang}&_user=${encodeURIComponent(getUserId(me))}`, {
            method: 'DELETE', headers: {
                'Content-Type': 'application/json'
            },
            credentials: "include"
        }).then(e => e.json());
    }, [lang, me]);

    const { mutate: deleteMutation, isLoading: isDeleting } = useMutation(deleteApiCall, {
        onSuccess: (response, itemsToDelete) => {
            if (!response.success) {
                addNotification({ title: t('command.error.execute', 'Erreur d\'exécution'), message: response.error, status: 'error' });
                return;
            }

            const command = createDeleteCommand(deleteApiCall, selectedModel.name, itemsToDelete);
            addCommand(command);
            addNotification({ title: command.successMessage, status: 'completed' });
            setCheckedItems([]); // Vider la sélection
            queryClient.invalidateQueries(['api/data', selectedModel.name]);
        },
        onError: (error) => {
            addNotification({ title: t('command.error.execute', 'Erreur d\'exécution'), message: error.message, status: 'error' });
        }
    });

    // --- NOUVEAU : Fonction pour supprimer UN SEUL item ---
    // C'est cette fonction que nous passerons à DataTable pour le bouton de la ligne.
    const handleSingleItemDeletion = (item) => {
        if (window.confirm(t('datatable.delete.confirmOne', 'Êtes-vous sûr de vouloir supprimer cet élément ?'))) {
            deleteMutation([item]);
        }
    };

    const handleDeletion = () => {
        if (window.confirm(t('datatable.delete.confirmMultiple', 'Êtes-vous sûr de vouloir supprimer les {{count}} éléments sélectionnés ?', { count: checkedItems.length }))) {
            deleteMutation(checkedItems);
        }
    };

    const importModelsMutation = useMutation((selectedModels) => {
       return fetch('/api/models/import', { method: 'POST', headers: {
           'Content-Type': 'application/json'
           },
           credentials: "include",body: JSON.stringify({ models: selectedModels.map(m => m.name) })
       })
    });

    // --- MODIFICATION : Vérifie si les vues sont configurées pour le modèle courant ---
    const configuredViews = useMemo(() => {
        if (!selectedModel) return { calendar: false, kanban: false };
        const modelSettings = viewSettings[selectedModel.name] || {};
        return {
            calendar: !!modelSettings.calendar?.titleField && !!modelSettings.calendar?.startField && !!modelSettings.calendar?.endField,
            kanban: !!modelSettings.kanban?.groupByField,
        };
    }, [viewSettings, selectedModel]);


    const handleConfigureCurrentView = () => {
        if (!selectedModel) return;

        switch (currentView) {
            case 'kanban':
                setKanbanModalOpen(true);
                break;
            case 'calendar':
                setCalendarModalOpen(true);
                break;
            default:
                // Pas de configuration pour la vue 'table'
                break;
        }
    };

    const handleAddData = (model, data)=>{

        if (!selectedModel || model.name !== selectedModel.name) {
            handleModelSelect(model);
        }

        if( data ){
            setFormData(data);
        }else {
            const t = model ? [...model.fields].reduce((acc, field) => {
                if (field.type === "relation") {
                    acc[field.name] = field.multiple ? [] : null;
                } else {
                    acc[field.name] = getDefaultForType(field);
                }
                return acc;
            }, {}) : [];
            t['_env'] = 'production';
            setFormData(t)
        }
        setEditionMode(false);
        setDataEditorVisible(true);
        setAPIInfoVisible(false);
        gtag("event", "select_content", {
            content_type: "select_model",
            content_id: model.name
        });
    }

    const onImportModels = (models) => {
        importModelsMutation.mutateAsync(models).then(e => {
            queryClient.invalidateQueries('api/models');
        });
        setImportModalVisible(false);
    }

    const [currentProfile, setCurrentProfile] = useLocalStorage('profile', null);
    const {isTourOpen, setIsTourOpen, currentTourSteps, allTourSteps, setTourStepIndex, setCurrentTourSteps, currentTour,setCurrentTour, addLaunchedTour, assistantConfig, setAssistantConfig} = useUI();

    const startTour = () => {
        setIsTourOpen(true);
    };

    const closeTour = (completedTourName) => {
        // On génère le nom du tour de démo pour le comparer
        // This function is called when ANY tour is closed.
        // It needs to persist the fact that the tour has been seen.

        // 1. Add the tour's unique name to the list of launched tours.
        // This list is managed by the UI context and stored in localStorage.
        if (addLaunchedTour) { // Check if the function exists to be safe
            addLaunchedTour(completedTourName);
        }

        // 2. Close the tour's UI.
        setIsTourOpen(false);

        // 3. Specific logic for the very first "demo" tour:
        // We also set the user's profile to mark that they are no longer a brand new user.
        // This prevents the demo tour from trying to launch on every page load.
        const demoTourName = `tour_${getObjectHash({steps: allTourSteps.demo || []})}`;

        // Si le tour qui vient de se terminer est le tour de démo
        if (completedTourName === demoTourName) {

            setIsTourOpen(false);
            setCurrentProfile({ lastSeen: new Date().toISOString() });
        }
    };

    useEffect(() => {
        if( !currentProfile ){
            setIsTourOpen(true);
        }
    }, [currentProfile])

    useEffect(() => {
        // Si un modèle est sélectionné...
        if (selectedModel) {
            // Récupérer les étapes du tour "datapacks"
            const datapacksSteps = allTourSteps.guides;
            // S'assurer que ce tour existe et a des étapes
            if (datapacksSteps && datapacksSteps.length > 0) {
                // 1. Définir les étapes du tour qui doit être affiché
                setCurrentTourSteps(datapacksSteps);
                // 2. Calculer le nom unique du tour et le définir comme tour courant
                // C'est l'clé qui manquait.
                const tourName = `tour_${getObjectHash({ steps: datapacksSteps })}`;
                setCurrentTour(tourName);
                // 3. Activer l'affichage du composant de tour
                setIsTourOpen(true);
            }
        }
    }, [selectedModel, allTourSteps]); // Ajout de allTourSteps aux dépendances pour la bonne pratique

    const handleShowTutorialMenu = () => {
        setTutorialDialogVisible(!tutorialDialogVisible);
    }
    return (
        <>
            <Tooltip id="tooltipField" />
            <>{/^demo[0-9]{1,2}$/.test(me.username) && (
                <TourSpotlight
                    name={"tour_"+getObjectHash({steps:currentTourSteps})}
                    steps={currentTourSteps}
                    isOpen={isTourOpen}
                    onClose={closeTour}
                />)}</>
            <div className="flex mg-1">

                <Button data-tooltip-place={'bottom'} data-tooltip-id={"tooltipField"} data-tooltip-html={t('dashboards.title')} onClick={() => {
                    nav('/user/'+getUserHash(me)+'/dashboards');
                }}><FaEye /></Button>
                <Button data-tooltip-place={'bottom'} data-tooltip-id={"tooltipField"} data-tooltip-html={t('views.workflow', 'Workflow')}  onClick={() => setWorkflowListModalOpen(true)} className={currentView === 'workflow' ? 'active' : ''}>
                    <FaProjectDiagram />
                </Button>
                {<ViewSwitcher
                    currentView={currentView}
                    onViewChange={handleSwitchView}
                    configuredViews={configuredViews}
                    onConfigureView={handleConfigureCurrentView}
                />}
                <div className="flex items-center gap-1 p-1 bg-gray-200 rounded-md">
                    <Button data-tooltip-place={'bottom'} onClick={undo} disabled={!canUndo} data-tooltip-id={"tooltipField"} data-tooltip-html={t('btns.undo', 'Annuler')}>
                        <FaUndo />
                    </Button>
                    <Button data-tooltip-place={'bottom'} onClick={redo} disabled={!canRedo} data-tooltip-id={"tooltipField"} data-tooltip-html={t('btns.redo', 'Rétablir')}>
                        <FaRedo />
                    </Button>
                </div>
                <div className="relative" ref={envDropdownContainerRef}>
                    <button
                        type="button"
                        onClick={() => setEnvDropdownOpen(prev => !prev)}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium cursor-pointer transition-colors shadow-sm"
                        style={{
                            backgroundColor: '#ffffff',
                            color: '#1e293b',
                            borderColor: '#cbd5e1'
                        }}
                        title={t('environments.filter', 'Filtrer par environnement')}
                        aria-haspopup="listbox"
                        aria-expanded={isEnvDropdownOpen}
                    >
                        <FaLayerGroup className="text-slate-600" />
                        {selectedEnvs.length === 0 ? (
                            <span className="text-slate-800 font-semibold">{t('environments.all', 'Tous les environnements')}</span>
                        ) : (
                            <div className="flex items-center gap-1">
                                {selectedEnvs.map(envName => {
                                    const envObj = availableEnvironments.find(e => e.name === envName);
                                    const color = envObj?.color || '#64748b';
                                    const badgeTextColor = isLightColor(color) ? '#0f172a' : '#ffffff';
                                    return (
                                        <span
                                            key={envName}
                                            className="px-1.5 py-0.5 rounded text-[10px] font-bold shadow-xs"
                                            style={{ backgroundColor: color, color: badgeTextColor }}
                                        >
                                            {envName}
                                        </span>
                                    );
                                })}
                            </div>
                        )}
                        <FaChevronDown className="text-slate-500 text-[10px] ml-1" />
                    </button>

                    {isEnvDropdownOpen && (
                        <div
                            role="listbox"
                            className="absolute left-0 top-full mt-1 w-56 bg-white border border-gray-200 rounded-md shadow-lg z-50 p-1 flex flex-col gap-1"
                        >
                            <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-gray-500 border-b border-gray-100">
                                <span>{t('environments.title', 'Environnements')}</span>
                                {selectedEnvs.length > 0 && (
                                    <button
                                        type="button"
                                        className="text-blue-600 hover:underline"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedEnvs([]);
                                            if (selectedModel?.name) {
                                                setPagedFilters(prev => {
                                                    const nextModelFilters = { ...(prev[selectedModel.name] || {}) };
                                                    delete nextModelFilters._env;
                                                    return {
                                                        ...prev,
                                                        [selectedModel.name]: nextModelFilters
                                                    };
                                                });
                                                setPage(1);
                                                queryClient.invalidateQueries(['api/data', selectedModel.name]);
                                            }
                                        }}
                                    >
                                        {t('environments.reset', 'Tous')}
                                    </button>
                                )}
                            </div>
                            <div className="max-h-60 overflow-y-auto flex flex-col gap-1 py-1">
                                {availableEnvironments.map(envItem => {
                                    const isChecked = selectedEnvs.includes(envItem.name);
                                    const badgeTextColor = isLightColor(envItem.color) ? '#0f172a' : '#ffffff';
                                    return (
                                        <label
                                            key={envItem.name}
                                            role="option"
                                            aria-selected={isChecked}
                                            className="flex items-center gap-2 px-2 py-1.5 rounded text-xs cursor-pointer hover:bg-gray-50 transition-colors"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={isChecked}
                                                onChange={() => handleToggleEnv(envItem.name)}
                                                style={{ accentColor: envItem.color }}
                                                className="cursor-pointer"
                                            />
                                            <span
                                                className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                                                style={{ backgroundColor: envItem.color }}
                                            />
                                            <span className="flex-1 font-medium text-gray-700">{envItem.name}</span>
                                            {isChecked && (
                                                <span
                                                    className="text-[10px] px-1 py-0.2 rounded font-semibold"
                                                    style={{ backgroundColor: envItem.color, color: badgeTextColor }}
                                                >
                                                    ✓
                                                </span>
                                            )}
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
                <Button  data-tooltip-place={'bottom'} data-tooltip-id={"tooltipField"} data-tooltip-html={t('btns.importModels')} onClick={() => {
                    setImportModalVisible(true);
                }} className="btn tourStep-import-model"><FaFileImport/><span className={"no-mobile-text"}> <Trans
                    i18nKey="btns.importModels">Modèles</Trans></span></Button>
                {isS3Configured && (<Button data-tooltip-place={'bottom'} data-tooltip-id={"tooltipField"} data-tooltip-html={t('btns.backup')}  onClick={handleBackup}><FaDatabase/></Button>)}
                <Button data-tooltip-place={'bottom'} data-tooltip-id={"tooltipField"} data-tooltip-html={t('backup.s3config.configure')} onClick={() => setS3ConfigOpen(true)}><FaWrench /></Button>

                <Button data-tooltip-place={'bottom'} data-tooltip-id={"tooltipField"} data-tooltip-html={t('btns.importPacks')} onClick={() => {
                    setShowPackGallery(true);
                }} className="btn tourStep-import-pack"><FaBoxOpen/><span className={"no-mobile-text"}><Trans
                    i18nKey="btns.importPacks">Packs</Trans></span></Button>
                <Button data-tooltip-place={'bottom'} data-tooltip-id={"tooltipField"} data-tooltip-html={t('btns.showTutos')} className={"tourStep-tutorials btn"} onClick={handleShowTutorialMenu} title={t("btns.showTutos")}><FaBookAtlas/><span className={"no-mobile-text"}><Trans
                    i18nKey="btns.showTutos">Tutoriels</Trans></span></Button>

                <DialogProvider>
                    {tutorialDialogVisible && (
                        <Dialog isClosable={true} isModal={true} onClose={() => setTutorialDialogVisible(false)}>
                            <TutorialsMenu />
                        </Dialog>
                    )}
                    {isWorkflowListModalOpen && (
                        <WorkflowSelectorModal
                            onClose={() => setWorkflowListModalOpen(false)}
                            onSelectWorkflow={(id) => {
                                nav(`?edit-workflow=${id}`);
                                setEditionMode(false)
                                mainPartRef.current?.scrollIntoView();
                                setCurrentView('workflow'); // Ajout pour forcer le changement de vue
                                setWorkflowListModalOpen(false);
                            }}
                        />
                    )}
                </DialogProvider>
                <Button  data-tooltip-place={'bottom'} data-tooltip-id={"tooltipField"} data-tooltip-html={t('btns.api', 'API')} className="btn" onClick={() => {
                    setAPIInfoVisible(true);
                    setDataEditorVisible(false);
                    setEditionMode(false);
                }}><FaBook/><span className={"no-mobile-text"}>{t('btns.api', 'API')}</span></Button>
            </div>

            <div className="datalayout flex flex-start">
                <ModelList tourSteps={currentTourSteps}
                           editionMode={editionMode}
                           onAPIInfo={(model) => {
                               setAPIInfoVisible(true);
                               setDataEditorVisible(false);
                               setEditionMode(false);
                               setSelectedModel(model);
                               gtag("event", "select_content", {
                                   content_type: "api",
                                   content_id: model.name
                               });
                           }} onImportModel={() => {
                    setImportModalVisible(true);
                }} onCreateModel={() => {
                    setSelectedModel(null);
                    setAPIInfoVisible(false);
                    setDataEditorVisible(false);
                    setEditionMode(true);
                    mainPartRef.current?.scrollIntoView({behavior: 'smooth'});
                    gtag("event", "select_content", {
                        content_type: "create_model",
                    });
                }} onEditModel={(model) => {
                    handleModelSelect(model);
                    setDataEditorVisible(false);
                    setAPIInfoVisible(false);
                    setEditionMode(true);

                    mainPartRef.current?.scrollIntoView({behavior: 'smooth'});
                    gtag("event", "select_content", {
                        content_type: "edit_model",
                        content_id: model.name
                    });
                }} onModelSelect={(model) => {
                    handleModelSelect(model);
                    setDataEditorVisible(false);
                    setEditionMode(false);
                    setAPIInfoVisible(false);
                    //mainPartRef.current?.scrollIntoView({behavior: 'smooth'});
                    gtag("event", "select_content", {
                        content_type: "select_model",
                        content_id: model.name
                    });
                           }} onImportPack={() => {
                               setShowPackGallery(true);
                }} onNewData={(model) => {
                    mainPartRef.current?.scrollIntoView({behavior: 'smooth'});
                    handleAddData(model);
                }}/>
                {(editionMode) && (
                    <ModelCreator ref={modelCreatorRef} onModelGenerated={() =>{
                        modelCreatorRef?.current?.scrollIntoView({behavior: 'smooth'});
                    }} initialModel={selectedModel} onModelSaved={(model) => {
                        setRefreshTime(new Date().getTime());
                        handleModelSelect(model);
                    }}/>)}

                {/* --- AJOUT : Affichage conditionnel de l'éditeur de workflow --- */}
                {workflowToEditId && (
                    <WorkflowEditor workflowId={workflowToEditId} />
                )}
            <div className="hidden-anchor" ref={mainPartRef}></div>

                {showDataEditor && (<DataEditor
                    ref={dataEditorRef}
                    key={selectedModel?.name}
                    isLoading={isLoading}
                    model={selectedModel}
                    formData={formData}
                    setFormData={setFormData}
                    refreshTime={refreshTime}
                    onSubmit={handleFormSubmit}
                    setRecord={setRecordToEdit}
                    record={recordToEdit} // Pass record to edit to DataEditor
                />)}


                {selectedModel && showAPIInfo && <APIInfo/>}
                {selectedModel && !showAPIInfo && !workflowToEditId && !generatedModels.find(g => g.name === selectedModel?.name) && (<div className="datas">

                    <h2 className={"field-bg p-2"}>{t(`model_${selectedModel?.name}`, selectedModel?.name)} <>({countByModel?.[selectedModel?.name]})</></h2>


                    {renderCurrentView()}

                    {isDataLoaded && currentView === 'table'  && (<>
                        {selectedModel && (<Pagination showElementsPerPage={true} onChange={page => {
                            // C'est maintenant le seul endroit qui met à jour la page.
                            setPage(page); // TODO: setPage is not a function
                            setCheckedItems([]);
                            gtag("event", "select_content", {
                                content_type: "change_page",
                                content_id: page
                            });
                            // On utilise refetchQueries pour forcer le rafraîchissement immédiatement.
                            queryClient.refetchQueries(['api/data', selectedModel.name, 'page']);
                        }} page={page} totalCount={countByModel[selectedModel.name]}
                                                       hasPreviousNext={true} visibleItemsCount={5}
                                                       elementsPerPage={elementsPerPage}/>)}
                        <div className="actions flex">
                            <Button onClick={() => {
                                setCheckedItems(paginatedDataByModel[selectedModel.name]);
                            }}><Trans i18nKey={"datatable.selectAll"}>Tout sélectionner</Trans></Button>
                            <Button onClick={handleDeletion} disabled={!checkedItems?.length || isDeleting}><Trans
                                i18nKey={"datatable.deleteSelection"}>Supprimer la sélection</Trans></Button>
                        </div>
                    </>)}
                </div>)}
            </div>

            <div className={"fabs"}>
                <Button data-tooltip-id={"tooltipField"} data-tooltip-html={t("btns.addData", "Ajouter une donnée au modèle")} className="fab plus-fab" onClick={() => {
                    mainPartRef.current.scrollIntoView({behavior: "smooth"});
                    handleAddData(selectedModel);
                }}><FaPlus/></Button>
                {me && <AssistantChat config={assistantConfig} />}
                <NotificationList />
            </div>

            <DialogProvider>
                {importModalVisible && (<Dialog onClose={() => {
                    setImportModalVisible(false)
                }} isModal={true} isClosable={true}>
                    <ModelImporter onImport={onImportModels}/>
                </Dialog>)}

                {showPackGallery && (
                    <Dialog isClosable={true} isModal={true} onClose={() => setShowPackGallery(false)}>
                        <PackGallery />
                    </Dialog>
                )}

                <CalendarConfigModal
                    isOpen={isCalendarModalOpen}
                    onClose={() => setCalendarModalOpen(false)}
                    onSave={handleSaveCalendarConfig}
                    modelFields={selectedModel?.fields ||[]}
                    initialSettings={currentModelViewSettings.calendar}
                />

                <KanbanConfigModal
                    isOpen={isKanbanModalOpen}
                    onClose={() => setKanbanModalOpen(false)}
                    onSave={handleSaveKanbanConfig}
                    model={selectedModel}
                    modelFields={selectedModel?.fields||[]}
                    initialSettings={currentModelViewSettings.kanban}
                />
                <S3ConfigDialog
                    isOpen={isS3ConfigOpen}
                    onClose={() => setS3ConfigOpen(false)}
                    initialSettings={currentModelViewSettings.kanban}
                />
            </DialogProvider>
        </>
    );
}


export default forwardRef(DataLayout);