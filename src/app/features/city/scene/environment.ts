import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './geometry-kit';
import type { ThemeParams } from './themes';

const SKY_RADIUS = 2400;

/** Sky dome, sun, ambient light, fog, clouds and stars. */
export class CityEnvironment {
  readonly sun = new DirectionalLight('#ffffff', 2);
  readonly hemi = new HemisphereLight('#ffffff', '#888888', 1);
  readonly fog = new Fog('#ffffff', 200, 900);

  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly stars: Points<BufferGeometry, PointsMaterial>;
  private readonly clouds = new Group();
  private readonly cloudMaterial = new MeshStandardMaterial({
    color: '#ffffff',
    roughness: 1,
    flatShading: true,
  });
  private radius = 60;

  constructor(private readonly scene: Scene) {
    this.sky = new Mesh(
      new SphereGeometry(SKY_RADIUS, 32, 16),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new Color() },
          horizon: { value: new Color() },
          bottom: { value: new Color() },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 top;
          uniform vec3 horizon;
          uniform vec3 bottom;
          varying vec3 vDir;
          void main() {
            float h = vDir.y;
            vec3 color = h > 0.0
              ? mix(horizon, top, pow(smoothstep(0.0, 0.62, h), 0.8))
              : mix(horizon, bottom, smoothstep(0.0, -0.35, h));
            gl_FragColor = vec4(color, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;

    this.stars = makeStars();

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 3;

    this.buildClouds();
    scene.add(this.sky, this.stars, this.sun, this.sun.target, this.hemi, this.clouds);
    scene.fog = this.fog;
  }

  /** Fits shadows and fog to the island. */
  setRadius(radius: number): void {
    this.radius = radius;
    const cam = this.sun.shadow.camera;
    const extent = radius * 1.15;
    cam.left = -extent;
    cam.right = extent;
    cam.top = extent;
    cam.bottom = -extent;
    cam.near = 1;
    cam.far = radius * 8;
    cam.updateProjectionMatrix();
  }

  apply(theme: ThemeParams): void {
    const sky = this.sky.material.uniforms;
    (sky['top'].value as Color).set(theme.skyTop);
    (sky['horizon'].value as Color).set(theme.skyHorizon);
    (sky['bottom'].value as Color).set(theme.skyBottom);

    this.fog.color.set(theme.fog);
    this.fog.near = this.radius * theme.fogNear * 2.2;
    this.fog.far = this.radius * theme.fogFar * 2.6;

    const elevation = (theme.sunElevation * Math.PI) / 180;
    const azimuth = (theme.sunAzimuth * Math.PI) / 180;
    const distance = this.radius * 3;
    this.sun.position.set(
      Math.cos(elevation) * Math.sin(azimuth) * distance,
      Math.sin(elevation) * distance,
      Math.cos(elevation) * Math.cos(azimuth) * distance,
    );
    this.sun.target.position.set(0, 0, 0);
    this.sun.color.set(theme.sunColor);
    this.sun.intensity = theme.sunIntensity;
    this.sun.shadow.intensity = theme.shadowOpacity;

    this.hemi.color.set(theme.hemiSky);
    this.hemi.groundColor.set(theme.hemiGround);
    this.hemi.intensity = theme.hemiIntensity;

    this.cloudMaterial.color.set(theme.cloud);
    this.stars.material.opacity = Math.max(0, theme.lamps - 0.35) * 1.4;
    this.stars.visible = this.stars.material.opacity > 0.01;
  }

  update(elapsed: number): void {
    this.clouds.rotation.y = elapsed * 0.004;
    for (const cloud of this.clouds.children) {
      cloud.position.y =
        (cloud.userData['baseY'] as number) + Math.sin(elapsed * 0.25 + cloud.id) * 1.5;
    }
  }

  /** Clouds float below and around the island, scaled to it. */
  layoutClouds(radius: number): void {
    for (const cloud of this.clouds.children) {
      const { angle, ring, height } = cloud.userData as {
        angle: number;
        ring: number;
        height: number;
      };
      cloud.position.set(
        Math.cos(angle) * radius * ring,
        height * radius,
        Math.sin(angle) * radius * ring,
      );
      cloud.userData['baseY'] = cloud.position.y;
      cloud.scale.setScalar(radius / 60);
    }
  }

  dispose(): void {
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.stars.geometry.dispose();
    this.stars.material.dispose();
    for (const cloud of this.clouds.children) (cloud as Mesh).geometry.dispose();
    this.cloudMaterial.dispose();
    this.scene.remove(this.sky, this.stars, this.sun, this.sun.target, this.hemi, this.clouds);
  }

  private buildClouds(): void {
    const random = rng(20261214);
    for (let i = 0; i < 14; i++) {
      const puffs = [];
      const count = 3 + Math.floor(random() * 4);
      for (let j = 0; j < count; j++) {
        const g = new IcosahedronGeometry(4 + random() * 5, 1);
        g.scale(1.6, 0.75, 1.1);
        g.translate((j - count / 2) * 5.5 + random() * 2, random() * 2, random() * 4 - 2);
        puffs.push(g);
      }
      const merged = mergeGeometries(puffs);
      for (const g of puffs) g.dispose();
      const cloud = new Mesh(merged, this.cloudMaterial);
      cloud.userData = {
        angle: (i / 14) * Math.PI * 2 + random() * 0.4,
        ring: 1.25 + random() * 0.9,
        height: i % 3 === 0 ? 0.35 + random() * 0.3 : -0.55 - random() * 0.6,
      };
      this.clouds.add(cloud);
    }
    this.layoutClouds(this.radius);
  }
}

function makeStars(): Points<BufferGeometry, PointsMaterial> {
  const random = rng(7);
  const count = 1400;
  const positions = new Float32Array(count * 3);
  const v = new Vector3();
  for (let i = 0; i < count; i++) {
    v.set(random() * 2 - 1, random() * 0.9 + 0.08, random() * 2 - 1)
      .normalize()
      .multiplyScalar(SKY_RADIUS * 0.9);
    positions.set([v.x, v.y, v.z], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const stars = new Points(
    geometry,
    new PointsMaterial({
      color: '#dfe7ff',
      size: 2.2,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    }),
  );
  stars.frustumCulled = false;
  return stars;
}
