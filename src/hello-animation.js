import * as THREE from "three";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";

/**
 * Apple's "Hello" Animation
 * Recreates the iconic setup animation with multiple languages
 */

// Languages array - "hello" in different languages
const languages = [
  "Hello", // English
  "Hola", // Spanish
  "Bonjour", // French
  "Ciao", // Italian
  "Hallo", // German
  "Olá", // Portuguese
  "Привет", // Russian
  "你好", // Chinese (Simplified)
  "こんにちは", // Japanese
  "안녕하세요", // Korean
  "مرحبا", // Arabic
  "שלום", // Hebrew
  "Namaste", // Hindi
  "Sawasdee", // Thai
  "Hej", // Swedish
];

class HelloAnimation {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000); // Black background like Apple

    // Animation state
    this.currentIndex = 0;
    this.isAnimating = false;
    this.currentTextMesh = null;
    this.animationStartTime = 0;

    // Timing constants (in seconds)
    this.FADE_IN_DURATION = 0.8;
    this.HOLD_DURATION = 1.5;
    this.FADE_OUT_DURATION = 0.8;
    this.TOTAL_DURATION =
      this.FADE_IN_DURATION + this.HOLD_DURATION + this.FADE_OUT_DURATION;

    // Setup
    this.setupCamera();
    this.setupRenderer();
    this.setupLights();
    this.loadFont();

    // Start animation loop
    this.animate();
  }

  setupCamera() {
    const sizes = {
      width: window.innerWidth,
      height: window.innerHeight,
    };

    // Use perspective camera for depth effect
    this.camera = new THREE.PerspectiveCamera(
      50,
      sizes.width / sizes.height,
      0.1,
      1000
    );
    this.camera.position.z = 100;

    // Handle resize
    window.addEventListener("resize", () => {
      sizes.width = window.innerWidth;
      sizes.height = window.innerHeight;
      this.camera.aspect = sizes.width / sizes.height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(sizes.width, sizes.height);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    });
  }

  setupRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  }

  setupLights() {
    // Ambient light for basic illumination
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    this.scene.add(ambientLight);

    // Directional light for subtle depth
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.5);
    directionalLight.position.set(0, 0, 1);
    this.scene.add(directionalLight);
  }

  loadFont() {
    const loader = new FontLoader();

    // Try to load a font - using a fallback if font file doesn't exist
    // In production, you'd load a TTF font file converted to JSON
    // For now, we'll create text using a simple approach

    // Check if we have a font file, otherwise use fallback
    const fontPath = "/fonts/helvetiker_regular.typeface.json";

    loader.load(
      fontPath,
      (font) => {
        this.font = font;
        this.startAnimation();
      },
      undefined,
      (error) => {
        console.warn("Font file not found, using fallback method:", error);
        // Create a fallback using basic geometry
        this.createFallbackText();
        this.startAnimation();
      }
    );
  }

  createTextMesh(text, font) {
    const geometry = new TextGeometry(text, {
      font: font,
      size: 12,
      depth: 0.5,
      curveSegments: 12,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelOffset: 0,
      bevelSegments: 5,
    });

    // Center the geometry
    geometry.computeBoundingBox();
    const centerOffset = new THREE.Vector3(
      -(geometry.boundingBox.max.x - geometry.boundingBox.min.x) / 2,
      -(geometry.boundingBox.max.y - geometry.boundingBox.min.y) / 2,
      -(geometry.boundingBox.max.z - geometry.boundingBox.min.z) / 2
    );
    geometry.translate(centerOffset.x, centerOffset.y, centerOffset.z);

    // Create material - white, emissive for glow effect
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 0.3,
      metalness: 0.1,
      roughness: 0.2,
      wireframe: true,
    });

    const mesh = new THREE.Mesh(geometry, material);
    return mesh;
  }

  createFallbackText() {
    // Fallback: Create text using a simpler method
    // This is a placeholder - in production you'd want to load a proper font
    console.log("Using fallback text rendering");
    this.font = null; // Mark as fallback
  }

  createFallbackTextMesh(text) {
    // Simple fallback using canvas texture
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    canvas.width = 1024;
    canvas.height = 256;

    context.fillStyle = "#ffffff";
    context.font = "bold 120px Arial, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;

    const geometry = new THREE.PlaneGeometry(20, 5);
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      side: THREE.DoubleSide,
      wireframe: true,
    });

    const mesh = new THREE.Mesh(geometry, material);
    return mesh;
  }

  startAnimation() {
    this.isAnimating = true;
    this.currentIndex = 0;
    this.animationStartTime = performance.now() / 1000;
    this.showNextWord();
  }

  showNextWord() {
    // Remove previous text if exists
    if (this.currentTextMesh) {
      this.scene.remove(this.currentTextMesh);
      if (this.currentTextMesh.geometry) {
        this.currentTextMesh.geometry.dispose();
      }
      if (this.currentTextMesh.material) {
        this.currentTextMesh.material.dispose();
      }
    }

    // Get current word
    const word = languages[this.currentIndex];

    // Create text mesh
    if (this.font) {
      this.currentTextMesh = this.createTextMesh(word, this.font);
    } else {
      this.currentTextMesh = this.createFallbackTextMesh(word);
    }

    // Set initial state (invisible, slightly scaled)
    this.currentTextMesh.material.opacity = 0;
    this.currentTextMesh.material.transparent = true;
    this.currentTextMesh.scale.set(0.8, 0.8, 0.8);

    this.scene.add(this.currentTextMesh);
    this.animationStartTime = performance.now() / 1000;
  }

  updateAnimation() {
    if (!this.currentTextMesh || !this.isAnimating) return;

    const currentTime = performance.now() / 1000;
    const elapsed = currentTime - this.animationStartTime;

    if (elapsed < this.FADE_IN_DURATION) {
      // Fade in phase
      const progress = elapsed / this.FADE_IN_DURATION;
      const easedProgress = this.easeInOutCubic(progress);

      this.currentTextMesh.material.opacity = easedProgress;
      const scale = 0.8 + easedProgress * 0.2; // Scale from 0.8 to 1.0
      this.currentTextMesh.scale.set(scale, scale, scale);
    } else if (elapsed < this.FADE_IN_DURATION + this.HOLD_DURATION) {
      // Hold phase - fully visible
      this.currentTextMesh.material.opacity = 1;
      this.currentTextMesh.scale.set(1, 1, 1);
    } else if (elapsed < this.TOTAL_DURATION) {
      // Fade out phase
      const fadeOutProgress =
        (elapsed - this.FADE_IN_DURATION - this.HOLD_DURATION) /
        this.FADE_OUT_DURATION;
      const easedProgress = this.easeInOutCubic(1 - fadeOutProgress);

      this.currentTextMesh.material.opacity = easedProgress;
      const scale = 1.0 - fadeOutProgress * 0.2; // Scale from 1.0 to 0.8
      this.currentTextMesh.scale.set(scale, scale, scale);
    } else {
      // Move to next word
      this.currentIndex = (this.currentIndex + 1) % languages.length;
      this.showNextWord();
    }
  }

  // Smooth easing function (cubic ease-in-out)
  easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  animate() {
    requestAnimationFrame(() => this.animate());

    this.updateAnimation();

    // Optional: subtle rotation for 3D effect
    if (this.currentTextMesh && this.font) {
      this.currentTextMesh.rotation.y =
        Math.sin(performance.now() / 2000) * 0.1;
    }

    this.renderer.render(this.scene, this.camera);
  }

  // Public methods
  pause() {
    this.isAnimating = false;
  }

  resume() {
    this.isAnimating = true;
    this.animationStartTime =
      performance.now() / 1000 - this.TOTAL_DURATION * 0.5;
  }

  reset() {
    this.currentIndex = 0;
    this.startAnimation();
  }
}

export default HelloAnimation;
