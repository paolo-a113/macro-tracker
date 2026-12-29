/** The fixed backdrop: soft colour blobs, rolling hills and a little paper grain. Purely decorative and never animated. */
export function Scene() {
  return (
    <div className="scene" aria-hidden="true">
      <svg className="hills" viewBox="0 0 1440 320" preserveAspectRatio="none">
        <path fill="#DDD0EC" d="M0 170 C 180 90 330 90 520 150 S 880 220 1080 130 S 1340 80 1440 120 V320 H0Z" />
        <path fill="#F3D9D6" d="M0 220 C 220 150 420 190 640 210 S 1040 150 1220 190 S 1400 220 1440 205 V320 H0Z" />
        <path fill="#CBDAC6" d="M0 262 C 200 215 380 235 600 262 S 960 290 1160 248 S 1380 238 1440 256 V320 H0Z" />
      </svg>
      <div className="grain" />
    </div>
  );
}
