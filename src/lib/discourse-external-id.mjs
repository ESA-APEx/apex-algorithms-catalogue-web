import { createHash } from "node:crypto";

const MAX_EXTERNAL_ID_LENGTH = 50; // Discourse's limit for topic external_id
const HASH_LENGTH = 8;

/**
 * Namespace for the catalogue's topic external IDs.
 *
 * Discourse keeps the external_id of deleted topics (they are only soft-deleted),
 * and a deleted topic's ID can't be reused or cleared without console access to the
 * forum. The first, build-time version of this integration used the bare service ID
 * and its topics were deleted, so the catalogue uses this prefix instead. If those
 * IDs ever have to be abandoned again, change the prefix; existing discussions under
 * the old prefix would then no longer be linked to their services.
 */
export const EXTERNAL_ID_PREFIX = "catalogue-";

/**
 * Maps a service ID to the external_id of its forum topic. The result only uses the
 * characters Discourse's `/t/external_id/:id` route accepts, and stays within its
 * length limit; IDs that don't fit are shortened and made unique with a hash.
 *
 * @param {string} serviceId
 */
export const getDiscourseExternalId = (serviceId) => {
  const externalId = `${EXTERNAL_ID_PREFIX}${serviceId}`;
  if (externalId.length <= MAX_EXTERNAL_ID_LENGTH && /^[\w-]+$/.test(externalId)) {
    return externalId;
  }
  const hash = createHash("sha256").update(serviceId).digest("hex").slice(0, HASH_LENGTH);
  const readable = externalId
    .replace(/[^\w-]+/g, "-")
    .slice(0, MAX_EXTERNAL_ID_LENGTH - HASH_LENGTH - 1);
  return `${readable}-${hash}`;
};
