# Register a static GLB candidate

Use the reviewed source digest, snapshot revision and parent roster from the host. Accept the sidecar only after checking its own trusted revision and source. The examples below use existing project records. A prompt, an untrusted sidecar and model extras cannot grant edit permission.

```js
import {writeNativeIdentity} from './src/native-identity.mjs';
import {partAddress} from './src/scene.mjs';

const result = await writeNativeIdentity(originalBytes, {
  sha256: snapshot.modelSHA,
  revision: snapshot.revision,
  parents: snapshot.members,
  rows: reviewedRegistry.slots,
  allowed: snapshot.approvedWalls.map(partAddress)
});
// Save result.bytes as a separate candidate. Record result.sourceHash,
// result.sha256 and result.count in the review job.
```

Each parent has assetId, parcelId, instanceId, entityId, memberId and revision. Include nodeIndex and partId when known. All six identity fields must be non-empty strings and match the corresponding row. A protected parent cannot be unlocked.

Each row adds partId, surfaceId, role, materialIntent, mesh, primitive, nodeIndex, material, triangles and explicit complementary protected and editable flags. Supply node, materialName and key to verify names and the encoded address. Indices locate data only within the pinned GLB. Never reconstruct stable IDs from a repeated mesh name. Every primitive must be represented exactly once.

Only explicitly approved opaque wall, main-wall or facade surfaces may be editable. When registering a read-only model, mark all rows protected and editable false and omit allowed. Geometry stays locked. The host must recheck permissions on every edit. The tool adds primitive extras on a copy and leaves binary data, materials and geometry unchanged. Re-index the copy through indexParts after GLTFLoader before review.

The supported subset is a single, self-contained, static glTF 2.0 scene with triangle primitives, unique mesh ownership and explicit materials. Convert instancing, animation, morph targets or extension-dependent assets separately before registration. Run a full glTF validator on imported assets separately. See test/native-identity.test.mjs for a runnable fixture.
