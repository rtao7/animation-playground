import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import GUI from "lil-gui";

/**
 * Base
 */
// Debug
const gui = new GUI();

// Canvas
const canvas = document.querySelector("canvas.webgl");

// Scene
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf0f0f0); // Light gray background

/**
 * Models
 */
// Performance: Use LoadingManager for better resource tracking
const loadingManager = new THREE.LoadingManager();
loadingManager.onProgress = (url, itemsLoaded, itemsTotal) => {
  const progress = (itemsLoaded / itemsTotal) * 100;
  if (progress % 25 === 0) {
    // Only log at 25% intervals to reduce console spam
    console.log(`Loading: ${progress.toFixed(0)}%`);
  }
};

const dracoLoader = new DRACOLoader(loadingManager);
dracoLoader.setDecoderPath("/draco/");
// Performance: Preload decoder for faster subsequent loads
dracoLoader.preload();

const gltfLoader = new GLTFLoader(loadingManager);
gltfLoader.setDRACOLoader(dracoLoader);

let mixer = null;
let cubeGroup = null; // THREE.Group containing all cubes
let isHovering = false; // Track hover state
let rotationSpeed = new THREE.Vector3(); // Rotation direction
const initialRotation = new THREE.Euler(0, 0, 0); // Initial orientation

// Performance optimizations: Cache mesh array for raycasting
let cachedMeshes = [];
let raycasterThrottleTime = 0;
const RAYCASTER_THROTTLE_MS = 16; // ~60fps for raycasting

// Performance: Shared materials to reduce memory usage
const outlineMaterial = new THREE.MeshBasicMaterial({
  color: 0x000000,
  side: THREE.BackSide,
});

const edgesMaterial = new THREE.LineBasicMaterial({
  color: 0x000000,
  linewidth: 2,
});

// Performance: Cache for shared geometries to avoid cloning
const geometryCache = new Map();

// Function to add outline to a mesh with enhanced black outline effect
const addOutline = (mesh) => {
  // Reuse geometry if already processed (for cloned meshes)
  let outlineGeometry;
  const cacheKey = mesh.geometry.uuid;
  if (geometryCache.has(cacheKey + "_outline")) {
    outlineGeometry = geometryCache.get(cacheKey + "_outline");
  } else {
    outlineGeometry = mesh.geometry.clone();
    geometryCache.set(cacheKey + "_outline", outlineGeometry);
  }
  const outlineMesh = new THREE.Mesh(outlineGeometry, outlineMaterial);
  outlineMesh.scale.multiplyScalar(1.03); // Thinner outline
  mesh.add(outlineMesh);
};

// Function to add edges to a mesh
const addEdges = (mesh) => {
  // Cache edge geometries to avoid recreating them
  const cacheKey = mesh.geometry.uuid;
  let edges;
  if (geometryCache.has(cacheKey + "_edges")) {
    edges = geometryCache.get(cacheKey + "_edges");
  } else {
    edges = new THREE.EdgesGeometry(mesh.geometry, 6); // 6 = angle threshold in degrees (lower = more edges, needed for rounded corners)
    geometryCache.set(cacheKey + "_edges", edges);
  }
  const edgesLine = new THREE.LineSegments(edges, edgesMaterial);
  mesh.add(edgesLine);
};

// Performance: Shared material for 2D art style
const artMaterial = new THREE.MeshBasicMaterial({
  color: 0xff0000, // Red color
});

// Function to convert mesh to 2D art style
const convertTo2DArt = (model) => {
  model.traverse((child) => {
    if (child.isMesh) {
      // Convert material to flat, unlit material for 2D art look
      const originalMaterial = child.material;
      if (originalMaterial) {
        // Reuse shared material, but preserve texture if exists
        child.material = originalMaterial.map
          ? new THREE.MeshBasicMaterial({
              color: 0xff0000,
              map: originalMaterial.map,
            })
          : artMaterial; // Use shared material instead of cloning
      }
      addOutline(child);
      addEdges(child);
    }
  });
};

// Function to create 8 cubes in a 2x2x2 grid
const createCubeGrid = (cubeModel, gap = 0.2, cubeSize = null) => {
  const cubes = [];

  // Get the size of the cube (calculate once if not provided)
  let size;
  if (cubeSize === null) {
    const box = new THREE.Box3().setFromObject(cubeModel);
    size = box.getSize(new THREE.Vector3());
    cubeSize = Math.max(size.x, size.y, size.z);
  }

  // Calculate spacing (cube size + gap)
  const spacing = cubeSize + gap;

  // Create 8 cubes in a 2x2x2 grid
  // Bottom layer (y = -spacing/2)
  // Top layer (y = spacing/2)
  const positions = [
    // Bottom layer (4 cubes)
    [-spacing / 2, -spacing / 2, -spacing / 2], // Bottom-left-back
    [spacing / 2, -spacing / 2, -spacing / 2], // Bottom-right-back
    [-spacing / 2, -spacing / 2, spacing / 2], // Bottom-left-front
    [spacing / 2, -spacing / 2, spacing / 2], // Bottom-right-front
    // Top layer (4 cubes)
    [-spacing / 2, spacing / 2, -spacing / 2], // Top-left-back
    [spacing / 2, spacing / 2, -spacing / 2], // Top-right-back
    [-spacing / 2, spacing / 2, spacing / 2], // Top-left-front
    [spacing / 2, spacing / 2, spacing / 2], // Top-right-front
  ];

  positions.forEach((pos, index) => {
    const clonedCube = cubeModel.clone();
    clonedCube.position.set(pos[0], pos[1], pos[2]);
    scene.add(clonedCube);
    cubes.push(clonedCube);
  });

  return cubes;
};

gltfLoader.load(
  "/models/cube.glb",
  (gltf) => {
    const model = gltf.scene;

    // Center the model at origin FIRST (before processing)
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const cubeSize = Math.max(size.x, size.y, size.z);

    // Translate model to center it at origin
    model.position.x = -center.x;
    model.position.y = -center.y;
    model.position.z = -center.z;

    // Create a group to hold all cubes as one entity
    cubeGroup = new THREE.Group();

    // Create 8 cubes BEFORE processing (faster cloning)
    const positions = [
      // Bottom layer (4 cubes)
      [-(cubeSize + 0.2) / 2, -(cubeSize + 0.2) / 2, -(cubeSize + 0.2) / 2],
      [(cubeSize + 0.2) / 2, -(cubeSize + 0.2) / 2, -(cubeSize + 0.2) / 2],
      [-(cubeSize + 0.2) / 2, -(cubeSize + 0.2) / 2, (cubeSize + 0.2) / 2],
      [(cubeSize + 0.2) / 2, -(cubeSize + 0.2) / 2, (cubeSize + 0.2) / 2],
      // Top layer (4 cubes)
      [-(cubeSize + 0.2) / 2, (cubeSize + 0.2) / 2, -(cubeSize + 0.2) / 2],
      [(cubeSize + 0.2) / 2, (cubeSize + 0.2) / 2, -(cubeSize + 0.2) / 2],
      [-(cubeSize + 0.2) / 2, (cubeSize + 0.2) / 2, (cubeSize + 0.2) / 2],
      [(cubeSize + 0.2) / 2, (cubeSize + 0.2) / 2, (cubeSize + 0.2) / 2],
    ];

    // Performance: Clone first (shallow clone shares geometries/materials), then process each
    // This avoids circular references from shared children
    positions.forEach((pos) => {
      // Shallow clone (faster) - geometries and materials are shared, but structure is unique
      const clonedCube = model.clone(false);
      clonedCube.position.set(pos[0], pos[1], pos[2]);
      // Process each clone individually to add outlines/edges (each gets its own children)
      convertTo2DArt(clonedCube);
      cubeGroup.add(clonedCube); // Add to group instead of scene
    });

    // Cache meshes array for raycasting (only traverse once)
    cubeGroup.traverse((child) => {
      if (child.isMesh) {
        cachedMeshes.push(child);
      }
    });

    // Set initial orientation
    cubeGroup.rotation.set(0, 0, 0);

    scene.add(cubeGroup); // Add the group to the scene

    console.log("Cube model loaded successfully, created 8 cubes in grid", {
      center,
      size,
    });
  },
  (progress) => {
    console.log(
      "Loading progress:",
      (progress.loaded / progress.total) * 100 + "%"
    );
  },
  (error) => {
    console.error("Error loading cube model:", error);
    // Create a fallback test cube with rounded corners
    const cubeSize = 2;
    const gap = 0.2;
    const spacing = cubeSize + gap;

    // Create a group to hold all cubes as one entity
    cubeGroup = new THREE.Group();

    const positions = [
      // Bottom layer (4 cubes)
      [-spacing / 2, -spacing / 2, -spacing / 2],
      [spacing / 2, -spacing / 2, -spacing / 2],
      [-spacing / 2, -spacing / 2, spacing / 2],
      [spacing / 2, -spacing / 2, spacing / 2],
      // Top layer (4 cubes)
      [-spacing / 2, spacing / 2, -spacing / 2],
      [spacing / 2, spacing / 2, -spacing / 2],
      [-spacing / 2, spacing / 2, spacing / 2],
      [spacing / 2, spacing / 2, spacing / 2],
    ];

    // Performance: Create shared geometry and material for fallback cubes
    const fallbackGeometry = new RoundedBoxGeometry(
      cubeSize,
      cubeSize,
      cubeSize,
      5,
      0.2
    );
    const fallbackMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });

    positions.forEach((pos) => {
      // Reuse geometry and material instead of creating new ones
      const cube = new THREE.Mesh(fallbackGeometry, fallbackMaterial);
      cube.position.set(pos[0], pos[1], pos[2]);
      addOutline(cube);
      addEdges(cube);
      cubeGroup.add(cube); // Add to group instead of scene
    });

    // Cache meshes for raycasting
    cubeGroup.traverse((child) => {
      if (child.isMesh) {
        cachedMeshes.push(child);
      }
    });

    // Set initial orientation
    cubeGroup.rotation.set(0, 0, 0);

    scene.add(cubeGroup); // Add the group to the scene

    console.log(
      "Using fallback test cube with rounded corners, created 8 cubes in grid"
    );
  }
);

/**
 * Lights
 * Using only ambient light for flat 2D art look (no shadows/shading)
 */
const ambientLight = new THREE.AmbientLight(0xffffff, 1.0);
scene.add(ambientLight);

/**
 * Sizes
 */
const sizes = {
  width: window.innerWidth,
  height: window.innerHeight,
};

window.addEventListener("resize", () => {
  // Update sizes
  sizes.width = window.innerWidth;
  sizes.height = window.innerHeight;

  // Update camera
  camera.aspect = sizes.width / sizes.height;
  camera.updateProjectionMatrix();

  // Update renderer
  renderer.setSize(sizes.width, sizes.height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

/**
 * Camera
 */
// Base camera
const camera = new THREE.PerspectiveCamera(
  75,
  sizes.width / sizes.height,
  0.1,
  100
);
camera.position.set(-8, 4, 8);
scene.add(camera);

// Controls
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1, 0);
controls.enableDamping = true;

/**
 * Renderer
 */
const renderer = new THREE.WebGLRenderer({
  canvas: canvas,
  antialias: true,
  powerPreference: "high-performance", // Prefer GPU performance over power saving
});
renderer.setSize(sizes.width, sizes.height);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
// Performance: Disable shadow maps since we're not using shadows
renderer.shadowMap.enabled = false;

/**
 * Hover Detection
 */
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

// Performance: Throttled mouse move event for raycasting
window.addEventListener("mousemove", (event) => {
  // Calculate mouse position in normalized device coordinates (-1 to +1)
  mouse.x = (event.clientX / sizes.width) * 2 - 1;
  mouse.y = -(event.clientY / sizes.height) * 2 + 1;

  // Throttle raycasting to reduce CPU usage
  const now = performance.now();
  if (now - raycasterThrottleTime < RAYCASTER_THROTTLE_MS) {
    return;
  }
  raycasterThrottleTime = now;

  // Update raycaster with camera and mouse position
  raycaster.setFromCamera(mouse, camera);

  // Check if any cube in the group is being hovered
  if (cubeGroup && cachedMeshes.length > 0) {
    // Use cached meshes array instead of traversing every frame
    const intersects = raycaster.intersectObjects(cachedMeshes, false);

    if (intersects.length > 0 && !isHovering) {
      // Just started hovering - generate random rotation direction
      isHovering = true;
      rotationSpeed
        .set(
          (Math.random() - 0.5) * 2, // Random between -1 and 1
          (Math.random() - 0.5) * 2,
          (Math.random() - 0.5) * 2
        )
        .normalize()
        .multiplyScalar(2); // Normalize and set speed
    } else if (intersects.length === 0 && isHovering) {
      // Stopped hovering
      isHovering = false;
    }
  }
});

/**
 * Animate
 */
const clock = new THREE.Clock();
let previousTime = 0;

const tick = () => {
  const elapsedTime = clock.getElapsedTime();
  const deltaTime = elapsedTime - previousTime;
  previousTime = elapsedTime;

  if (mixer) {
    mixer.update(deltaTime);
  }

  // Rotate entire group on hover as one entity
  if (cubeGroup) {
    if (isHovering) {
      // Rotate when hovering
      cubeGroup.rotation.x += rotationSpeed.x * deltaTime;
      cubeGroup.rotation.y += rotationSpeed.y * deltaTime;
      cubeGroup.rotation.z += rotationSpeed.z * deltaTime;
    } else {
      // Performance: Only lerp if rotation is significantly different
      const threshold = 0.001;
      if (
        Math.abs(cubeGroup.rotation.x - initialRotation.x) > threshold ||
        Math.abs(cubeGroup.rotation.y - initialRotation.y) > threshold ||
        Math.abs(cubeGroup.rotation.z - initialRotation.z) > threshold
      ) {
        // Smoothly return to initial orientation when not hovering
        cubeGroup.rotation.x = THREE.MathUtils.lerp(
          cubeGroup.rotation.x,
          initialRotation.x,
          0.1
        );
        cubeGroup.rotation.y = THREE.MathUtils.lerp(
          cubeGroup.rotation.y,
          initialRotation.y,
          0.1
        );
        cubeGroup.rotation.z = THREE.MathUtils.lerp(
          cubeGroup.rotation.z,
          initialRotation.z,
          0.1
        );
      } else {
        // Snap to initial rotation when close enough to avoid infinite lerping
        cubeGroup.rotation.set(
          initialRotation.x,
          initialRotation.y,
          initialRotation.z
        );
      }
    }
  }

  // Update controls
  controls.update();

  // Render
  renderer.render(scene, camera);

  // Call tick again on the next frame
  window.requestAnimationFrame(tick);
};

tick();
