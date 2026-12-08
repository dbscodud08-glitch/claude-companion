import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BrightnessContrastShader } from 'three/addons/shaders/BrightnessContrastShader.js';

const MODEL_URL = new URL('./assets/character.glb', import.meta.url).href;

// Base yaw (radians) applied to the model so it sits in the reference 3/4
// composition (face + left flank toward camera). Tuned live, then baked here.
const MODEL_YAW = -5 * Math.PI / 180;

/**
 * 3D character backed by a GLB model (src/renderer/assets/character.glb).
 *
 * The bundled model is rigged with clips grouped by state — default(_N)/status/
 * question(_N)/done — driven by an AnimationMixer via setActivity('idle'|
 * 'working'|'waiting'|'done'); a group with several `${name}_N` variants picks
 * one at random each time that state is entered (see _findClip). A separate
 * random_N pool plays itself rarely while idle (see _armRandomIdleTimer).
 * If a static (unrigged) GLB is swapped in instead (CUSTOM_MODEL.md), the same
 * activity names instead drive procedural whole-body motion in _tick.
 *
 *   const c = new Character(canvas);
 *   c.start();
 *   c.setActivity('idle'|'working'|'waiting'|'done');
 *   c.setMood('happy'|'thinking'|'error'|'idle');
 *   c.bounce();
 *   c.talk(ms);
 */
export class Character {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    this.camera.position.set(0, 0.9, 4.5);
    this.camera.lookAt(0, 0.8, 0);

    // Post-processing: a contrast bump (widget otherwise reads a bit flat).
    // OutputPass must be last — it applies the renderer's sRGB output
    // conversion that a direct renderer.render() call would normally do itself.
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.contrastPass = new ShaderPass(BrightnessContrastShader);
    this.contrastPass.uniforms.contrast.value = 0.1;
    this.composer.addPass(this.contrastPass);
    this.composer.addPass(new OutputPass());

    // root holds the model and receives all procedural motion
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this._addLights();

    this.clock = new THREE.Clock();
    this.walkDirection = 1;
    this.walkOffset = 0;
    this.walkSpeed = 0.18;
    this.walkRange = 0.06;
    this.mood = 'idle';

    // Pose: base facing yaw, camera pitch (look-down angle), and zoom.
    this._baseYaw = MODEL_YAW;
    this._camPitch = THREE.MathUtils.degToRad(12);
    this._zoom = 1;
    this._pendingBounce = 0;
    this._talkActive = false;
    this._talkUntil = 0;
    this._modelHeight = 1.6;
    this._materials = [];   // { mat, baseEmissive } for mood tinting
    this._loaded = false;

    // Activity states, each backed by a named clip in character.glb:
    //   'idle' (default.glb clip) | 'working' (status.glb) |
    //   'waiting' (question.glb) | 'done' (done.glb)
    // 'random_1' is not a settable activity — it's a rare one-shot the
    // character plays on its own while idle (see _armRandomIdleTimer).
    // One-shots:  jump(), bounce(), talk()
    this.activity = 'idle';
    this._jumpY = 0;
    this._jumpV = 0;
    this._randomIdleTimer = null;
    this._playingRandomIdle = false;

    this._initPose().then(() => this._loadModel());

    this._resize();
    window.addEventListener('resize', () => this._resize());
  }

  _addLights() {
    // Pure neutral white lighting so the clay texture keeps its true colors —
    // no warm (sepia) or cool (blue) cast. Soft hemisphere + gentle key/fill.
    // Lower flat fill (hemisphere/ambient) lets shadows deepen for contrast,
    // while a strong directional key keeps the lit side bright.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xe6e6ec, 1.5));
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.65));

    const key = new THREE.DirectionalLight(0xffffff, 3.2);
    key.position.set(2, 4, 3);
    this.scene.add(key);

    // Front fill toward the camera so the visible face/chest stays bright.
    const front = new THREE.DirectionalLight(0xffffff, 1.3);
    front.position.set(0, 1, 5);
    this.scene.add(front);

    const fill = new THREE.DirectionalLight(0xffffff, 0.6);
    fill.position.set(-3, 2, 2);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 0.6);
    rim.position.set(0, 2, -3);
    this.scene.add(rim);
  }

  // Pull the current pose (yaw/pitch/zoom) before the model loads. Pulling
  // (vs. main pushing it at 'ready-to-show') avoids a startup race where the
  // push could arrive before this renderer's IPC listener was attached.
  async _initPose() {
    if (!window.companion || typeof window.companion.getPose !== 'function') return;
    try {
      const pose = await window.companion.getPose();
      if (!pose) return;
      if (pose.yawDeg != null) this._baseYaw = THREE.MathUtils.degToRad(pose.yawDeg);
      if (pose.pitchDeg != null) this._camPitch = THREE.MathUtils.degToRad(pose.pitchDeg);
      if (pose.zoom != null) this._zoom = pose.zoom;
    } catch (err) {
      console.warn('[companion] getPose IPC failed, using baked-in defaults:', err);
    }
  }

  async _loadModel() {
    const loader = new GLTFLoader();
    // Preferred path: bytes delivered over IPC from the main process.
    if (window.companion && typeof window.companion.getModel === 'function') {
      try {
        const arrayBuffer = await window.companion.getModel();
        loader.parse(
          arrayBuffer,
          '',
          (gltf) => this._onModelLoaded(gltf),
          (err) => {
            console.error('[companion] failed to parse model:', err);
            this._buildFallback();
          }
        );
        return;
      } catch (err) {
        console.warn('[companion] getModel IPC failed, falling back to URL:', err);
      }
    }
    // Fallback: load by URL (works if webSecurity allows file:// fetch).
    loader.load(
      MODEL_URL,
      (gltf) => this._onModelLoaded(gltf),
      undefined,
      (err) => {
        console.error('[companion] failed to load model:', err);
        this._buildFallback();
      }
    );
  }

  _onModelLoaded(gltf) {
    const model = gltf.scene;

    // Normalize size: scale so the model fits TARGET, then drop feet to y=0
    // and center it horizontally.
    const TARGET = 1.6;
    let box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const s = TARGET / maxDim;
    model.scale.setScalar(s);

    // Apply the facing rotation BEFORE measuring, so the framing box reflects
    // the on-screen silhouette (a quadruped rotated 3/4 is wider than its
    // unrotated bounds) — otherwise the head/rear gets clipped.
    model.rotation.y = this._baseYaw;

    box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.x += -center.x;
    model.position.z += -center.z;
    model.position.y += -box.min.y; // feet on the ground plane

    box = new THREE.Box3().setFromObject(model);
    this._modelSize = box.getSize(new THREE.Vector3());
    this._modelHeight = this._modelSize.y;

    // Collect materials for mood tinting and fix common trimesh export quirks:
    // metallicFactor defaults to 1 (renders near-black without an env map) and
    // the base-color texture must be tagged sRGB or colors look washed out.
    model.traverse((o) => {
      if (o.isMesh && o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          // Clay look: non-metallic, mostly matte but with a touch of soft
          // sheen (roughness < 1) so it doesn't read flat/dull.
          if ('metalness' in m) m.metalness = 0;
          if ('roughness' in m) m.roughness = 0.7;
          // Slightly darken the base color — the clay look otherwise reads too
          // bright under the lighting rig. Applies to every material, so it
          // holds across all activity clips (idle/working/waiting/done).
          if (m.color) m.color.multiplyScalar(0.1);
          if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
          if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
          if (m.emissive) {
            this._materials.push({ mat: m, baseEmissive: m.emissive.clone() });
          }
          m.needsUpdate = true;
        });
      }
    });

    this.model = model;
    this.root.add(model);
    this._loaded = true;
    this._frameCamera();
    this.setMood(this.mood);

    // If the loaded GLB carries animation clips (rigged model from Meshy / Mixamo /
    // Blender etc.), drive bone movement from them. Otherwise the procedural _tick
    // continues to animate the whole body (current behaviour).
    if (gltf.animations && gltf.animations.length) {
      this.mixer = new THREE.AnimationMixer(this.model);
      this.clips = gltf.animations;
      this._currentAction = null;
      this.playClipFor(this.activity); // start with the current activity's clip
      this._armRandomIdleTimer();
    }
  }

  // Our activity names map to a GROUP of clips baked into character.glb (see
  // Desktop/glb/{default,default_2,status,question,question_2,done}.glb) —
  // a group is the clip named exactly like the prefix, plus any `${prefix}_N`
  // variants (e.g. 'default' + 'default_2'). One is picked at random each time
  // the activity is (re)entered. Falls back to a substring match, then the
  // first clip, so a differently-named single-clip GLB still plays something.
  _findClip(activityName) {
    if (!this.clips || !this.clips.length) return null;
    const groupPrefixFor = { idle: 'default', working: 'status', waiting: 'question', done: 'done' };
    const prefix = groupPrefixFor[activityName] || activityName;
    const group = this.clips.filter((c) => c.name === prefix || (c.name || '').startsWith(`${prefix}_`));
    if (group.length) return group[Math.floor(Math.random() * group.length)];
    const lc = prefix.toLowerCase();
    const loose = this.clips.find((c) => (c.name || '').toLowerCase().includes(lc));
    return loose || this.clips[0];
  }

  // The rare idle easter-egg pool (random_1, random_2, ...) isn't tied to an
  // activity name, so it's picked separately from _findClip's per-state groups.
  _pickRandomIdleClip() {
    if (!this.clips) return null;
    const pool = this.clips.filter((c) => /^random_\d+$/.test(c.name || ''));
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // Crossfade to the clip that best matches the requested activity. All of our
  // activity clips (idle/working/waiting/done) loop; the random_N pool is a
  // one-shot played separately by _playRandomIdleOnce.
  playClipFor(activityName) {
    if (!this.mixer) return false;
    const clip = this._findClip(activityName);
    if (!clip) return false;
    const next = this.mixer.clipAction(clip);
    next.setLoop(THREE.LoopRepeat);
    next.clampWhenFinished = false;
    next.reset();
    next.play();
    if (this._currentAction && this._currentAction !== next) {
      this._currentAction.crossFadeTo(next, 0.25, false);
    }
    this._currentAction = next;
    return true;
  }

  // Very occasionally, while idle, play the random_1 clip once and return to
  // the default idle loop — a rare bit of extra life for a character that's
  // doing nothing.
  _armRandomIdleTimer() {
    const delay = (2 + Math.random() * 2) * 24 * 60 * 60 * 1000; // ~2–4 days (avg 3 days)
    this._randomIdleTimer = setTimeout(() => {
      if (this.activity === 'idle' && !this._playingRandomIdle) this._playRandomIdleOnce();
      this._armRandomIdleTimer();
    }, delay);
  }

  _playRandomIdleOnce() {
    if (!this.mixer) return;
    const clip = this._pickRandomIdleClip();
    if (!clip) return;
    this._playingRandomIdle = true;
    const action = this.mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce, 0);
    action.clampWhenFinished = true;
    action.reset();
    action.play();
    if (this._currentAction && this._currentAction !== action) {
      this._currentAction.crossFadeTo(action, 0.3, false);
    }
    this._currentAction = action;

    const onFinished = (e) => {
      if (e.action !== action) return;
      this.mixer.removeEventListener('finished', onFinished);
      this._playingRandomIdle = false;
      if (this.activity === 'idle') this.playClipFor('idle');
    };
    this.mixer.addEventListener('finished', onFinished);
  }

  // Fallback simple sphere if the GLB can't be loaded — keeps the widget alive.
  _buildFallback() {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffd6a5, roughness: 0.5 });
    const geo = new THREE.SphereGeometry(0.8, 32, 24);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.8;
    this.model = mesh;
    this._modelHeight = 1.6;
    this._materials.push({ mat, baseEmissive: mat.emissive.clone() });
    this.root.add(mesh);
    this._loaded = true;
    this._frameCamera();
  }

  // Place the camera so the whole model fits the (portrait) frame with margin.
  _frameCamera() {
    const size = this._modelSize || new THREE.Vector3(1.6, 1.6, 1.6);
    const h = size.y || 1.6;
    const w = Math.max(size.x, size.z) || 1.6;
    const midY = h * 0.5;
    const MARGIN = 1.25; // room so the head/feet don't clip while bobbing

    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const aspect = this.camera.aspect || 0.8;
    // Distance needed to fit height, and to fit width given the camera aspect.
    const distH = (h / 2) / Math.tan(vFov / 2);
    const distW = (w / 2) / (Math.tan(vFov / 2) * aspect);
    const dist = (Math.max(distH, distW) * MARGIN) / (this._zoom || 1);

    // Orbit the camera up by _camPitch so it looks slightly down at the model.
    const p = this._camPitch || 0;
    this.camera.position.set(0, midY + dist * Math.sin(p), dist * Math.cos(p));
    this.camera.lookAt(0, midY, 0);
    this.camera.updateProjectionMatrix();
  }

  // Live pose tuning (driven over IPC). Angles in degrees; zoom>1 = closer.
  setPose({ yawDeg, pitchDeg, zoom } = {}) {
    if (yawDeg != null) {
      this._baseYaw = THREE.MathUtils.degToRad(yawDeg);
      if (this.model) this.model.rotation.y = this._baseYaw;
    }
    if (pitchDeg != null) this._camPitch = THREE.MathUtils.degToRad(pitchDeg);
    if (zoom != null) this._zoom = zoom;
    this._frameCamera();
  }

  _resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  start() {
    this._raf = requestAnimationFrame(() => this._tick());
  }

  stop() {
    if (this._raf) cancelAnimationFrame(this._raf);
    if (this._randomIdleTimer) clearTimeout(this._randomIdleTimer);
  }

  setMood(mood) {
    this.mood = mood;
    let tint = null;
    let intensity = 0;
    // Keep tints subtle so the clay base color stays recognizable.
    // 'happy'/'idle'/'thinking' apply no tint at all (true clay color) —
    // the widget keeps its real color while working; only 'error' tints.
    if (mood === 'error') { tint = new THREE.Color(0xff4a4a); intensity = 0.2; }

    this._materials.forEach(({ mat, baseEmissive }) => {
      if (!mat.emissive) return;
      if (tint) {
        mat.emissive.copy(baseEmissive).lerp(tint, intensity);
      } else {
        mat.emissive.copy(baseEmissive);
      }
      mat.needsUpdate = true;
    });
  }

  bounce() {
    this._pendingBounce = 0.12;
  }

  // Switch persistent activity: 'idle' | 'working' | 'waiting' | 'done'.
  // If the model is rigged, this crossfades to the matching clip; otherwise
  // the procedural _tick below shapes whole-body motion from the name.
  setActivity(name) {
    if (!['idle', 'working', 'waiting', 'done'].includes(name)) return;
    if (this.activity === name) return;
    this.activity = name;
    if (this.mixer) this.playClipFor(name);
  }

  // One-shot jump (initial upward velocity, gravity pulls back).
  jump(power = 1.4) {
    this._jumpV = power;
  }

  // No mouth rig — simulate "talking" with a brief squash-and-stretch nod.
  talk(ms = 1500) {
    this._talkActive = true;
    this._talkUntil = performance.now() + ms;
  }

  _tick() {
    // A single getDelta() call per frame — getElapsedTime() also calls
    // getDelta() internally, so calling both back-to-back starves dt to ~0
    // (harmless for the old sin(t)-driven procedural motion, but fatal for
    // AnimationMixer.update(dt), which never advances without a real dt).
    const dt = this.clock.getDelta();
    this._elapsed = (this._elapsed || 0) + dt;
    const t = this._elapsed;

    if (this.mixer) this.mixer.update(dt);

    // When the model is rigged (clips), the mixer drives bones — skip the
    // whole-body procedural transforms (walk/tilt/bob/jump/dance/sway).
    // Keep talk() squash and bounce() overlay as a subtle additive layer.
    if (this._loaded && this.mixer) {
      this.root.position.y = this._pendingBounce;
      this._pendingBounce = Math.max(0, this._pendingBounce - dt * 1.4);
      if (this._talkActive && this.model) {
        if (performance.now() > this._talkUntil) {
          this._talkActive = false;
          this.root.scale.set(1, 1, 1);
        } else {
          const w = Math.sin(t * 16);
          this.root.scale.y = 1 + w * 0.04;
          this.root.scale.x = 1 - w * 0.03;
          this.root.scale.z = 1 - w * 0.03;
        }
      }
    } else if (this._loaded) {
      // No rig on this model (e.g. a static custom character.glb per
      // CUSTOM_MODEL.md, or the fallback sphere) — shape whole-body motion
      // procedurally from the activity name instead of playing a clip.
      const act = this.activity;
      const moving = (act === 'working');

      // Walk wander while working; drift back to center otherwise.
      if (moving) {
        this.walkOffset += dt * this.walkSpeed * this.walkDirection;
        if (this.walkOffset > this.walkRange) { this.walkOffset = this.walkRange; this.walkDirection = -1; }
        else if (this.walkOffset < -this.walkRange) { this.walkOffset = -this.walkRange; this.walkDirection = 1; }
        this.root.position.x = this.walkOffset;
      } else {
        this.root.position.x = THREE.MathUtils.lerp(this.root.position.x, 0, 1 - Math.exp(-dt * 4));
        this.walkOffset = this.root.position.x;
      }

      // Gentle idle sway.
      const sway = Math.sin(t * 0.6) * 0.06;
      this.root.rotation.y = THREE.MathUtils.lerp(this.root.rotation.y, sway, 0.05);
      if (this.model) {
        this.model.rotation.y = THREE.MathUtils.lerp(this.model.rotation.y, this._baseYaw, 1 - Math.exp(-dt * 6));
      }

      // Breathing bob — bigger/faster while working.
      const bobAmp = act === 'working' ? 0.075 : 0.03;
      const bobFreq = act === 'working' ? 5.5 : 2.4;
      const bob = Math.sin(t * bobFreq) * bobAmp;

      // Jump physics — simple gravity arc.
      if (this._jumpV !== 0 || this._jumpY > 0.001) {
        this._jumpY += this._jumpV * dt;
        this._jumpV -= 4.5 * dt;
        if (this._jumpY <= 0) { this._jumpY = 0; this._jumpV = 0; }
      } else {
        this._jumpY = 0;
      }

      this.root.position.y = bob + this._pendingBounce + this._jumpY;
      this._pendingBounce = Math.max(0, this._pendingBounce - dt * 1.4);

      // Talk: quick squash-and-stretch + small nod
      if (this._talkActive && this.model) {
        if (performance.now() > this._talkUntil) {
          this._talkActive = false;
          this.root.scale.set(1, 1, 1);
          this.root.rotation.x = 0;
        } else {
          const w = Math.sin(t * 16);
          this.root.scale.y = 1 + w * 0.04;
          this.root.scale.x = 1 - w * 0.03;
          this.root.scale.z = 1 - w * 0.03;
          this.root.rotation.x = Math.sin(t * 8) * 0.04;
        }
      }
    }

    this.composer.render();
    this._raf = requestAnimationFrame(() => this._tick());
  }
}
