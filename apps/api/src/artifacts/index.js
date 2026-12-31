// Workspace artifact service module exports (CORE-12).

export {
  createArtifactService,
  ArtifactError,
  publicArtifact,
  ARTIFACT_KINDS,
  MAX_ARTIFACT_BYTES,
} from './service.js';
export { createArtifactStore } from './store.js';
export { createArtifactRouter } from './routes.js';
