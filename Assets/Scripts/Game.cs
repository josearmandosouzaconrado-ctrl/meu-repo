using System.Collections.Generic;
using UnityEngine;

namespace ChuvaDeEstrelas
{
    /// <summary>
    /// Jogo "Chuva de Estrelas".
    /// Tudo (câmera, sprites, sons e interface) é criado por código,
    /// então não é preciso montar nada dentro do editor da Unity.
    ///
    /// Como jogar: arraste o dedo para mover a nave, pegue as estrelas
    /// amarelas e desvie dos meteoros. A velocidade aumenta com o tempo.
    /// </summary>
    public class Game : MonoBehaviour
    {
        enum State { Menu, Playing, GameOver }

        class Faller
        {
            public Transform T;
            public bool IsStar;
            public float Speed;
            public float Radius;
            public float Spin;
        }

        class Particle
        {
            public Transform T;
            public SpriteRenderer Sr;
            public Color Color;
            public Vector3 Vel;
            public float Life;
            public float MaxLife;
            public float Size;
        }

        class BgStar
        {
            public Transform T;
            public SpriteRenderer Sr;
            public float Speed;
            public float Phase;
            public float BaseAlpha;
        }

        // ---------- Ajustes de jogabilidade ----------
        const int StartLives = 3;
        const float PlayerRadius = 0.3f;
        const float PlayerOffsetFromBottom = 1.6f;
        const float PlayerMoveSpeed = 20f;
        const float InvulnerableTime = 1.5f;
        const int PointsPerStar = 10;
        const string HighScoreKey = "recorde";

        static readonly Color BackgroundColor = new Color(0.03f, 0.05f, 0.13f);
        static readonly Color StarColor = new Color(1f, 0.88f, 0.25f);
        static readonly Color ShipColor = new Color(0.35f, 0.9f, 1f);
        static readonly Color MeteorDustColor = new Color(0.85f, 0.45f, 0.25f);

        static Game instance;

        Camera cam;
        Sprite circleSprite, glowSprite, starSprite, shipSprite, meteorSprite;
        Transform player, flame;
        SpriteRenderer playerSr, flameSr;

        readonly List<Faller> fallers = new List<Faller>();
        readonly List<Particle> particles = new List<Particle>();
        readonly List<BgStar> bgStars = new List<BgStar>();

        State state = State.Menu;
        int score, highScore, lives;
        bool newRecord;
        float elapsed, spawnTimer, scoreTimer, invulnerable, stateTimer, shake;
        float targetX;

        AudioSource audioSrc;
        AudioClip collectClip, hitClip, gameOverClip, startClip;

        GUIStyle titleStyle, bigStyle, midStyle, smallStyle, hudLeftStyle, hudRightStyle;
        int stylesForHeight = -1;

        // Garante que o jogo exista mesmo se a cena estiver vazia.
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Bootstrap()
        {
            if (instance == null)
                new GameObject("Game").AddComponent<Game>();
        }

        void Awake()
        {
            if (instance != null && instance != this)
            {
                Destroy(gameObject);
                return;
            }
            instance = this;

            Application.targetFrameRate = 60;
            Screen.orientation = ScreenOrientation.Portrait;
            highScore = PlayerPrefs.GetInt(HighScoreKey, 0);

            SetupCamera();
            CreateSprites();
            CreateAudio();
            CreateBackground();
            CreatePlayer();
        }

        // ===================================================================
        // Montagem
        // ===================================================================

        void SetupCamera()
        {
            cam = Camera.main;
            if (cam == null)
            {
                var go = new GameObject("Main Camera");
                go.tag = "MainCamera";
                cam = go.AddComponent<Camera>();
                go.AddComponent<AudioListener>();
            }
            cam.orthographic = true;
            cam.orthographicSize = 5f;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = BackgroundColor;
            cam.transform.position = new Vector3(0f, 0f, -10f);

            if (FindObjectOfType<AudioListener>() == null)
                cam.gameObject.AddComponent<AudioListener>();
        }

        float HalfHeight => cam.orthographicSize;
        float HalfWidth => cam.orthographicSize * cam.aspect;

        void CreateSprites()
        {
            circleSprite = MakeSprite(64, (u, v) =>
                new Color(1f, 1f, 1f, u * u + v * v < 0.25f ? 1f : 0f));

            glowSprite = MakeSprite(64, (u, v) =>
            {
                float d = Mathf.Sqrt(u * u + v * v) / 0.5f;
                float a = Mathf.Clamp01(1f - d);
                return new Color(1f, 1f, 1f, a * a);
            });

            var starPoly = new Vector2[10];
            for (int k = 0; k < 10; k++)
            {
                float ang = Mathf.PI / 2f + k * Mathf.PI / 5f;
                float r = k % 2 == 0 ? 0.48f : 0.21f;
                starPoly[k] = new Vector2(Mathf.Cos(ang) * r, Mathf.Sin(ang) * r);
            }
            starSprite = MakeSprite(96, (u, v) =>
                new Color(1f, 1f, 1f, InPolygon(starPoly, u, v) ? 1f : 0f));

            var shipPoly = new[]
            {
                new Vector2(0f, 0.48f), new Vector2(0.42f, -0.42f),
                new Vector2(0f, -0.2f), new Vector2(-0.42f, -0.42f),
            };
            shipSprite = MakeSprite(96, (u, v) =>
            {
                if (!InPolygon(shipPoly, u, v)) return Color.clear;
                // Cabine mais clara no centro
                float cockpit = (u * u) / 0.006f + ((v - 0.1f) * (v - 0.1f)) / 0.02f;
                return cockpit < 1f ? new Color(0.85f, 1f, 1f, 1f) : Color.white;
            });

            float seed = Random.Range(0f, 100f);
            meteorSprite = MakeSprite(96, (u, v) =>
            {
                float d2 = u * u + v * v;
                if (d2 > 0.46f * 0.46f) return Color.clear;
                float n = Mathf.PerlinNoise(u * 7f + seed, v * 7f + seed);
                float crater = Mathf.PerlinNoise(u * 4f + seed * 2f, v * 4f - seed) > 0.62f ? 0.65f : 1f;
                float light = Mathf.Clamp01(0.9f - (u - v) * 0.8f);
                float k = (0.6f + 0.5f * n) * crater * (0.55f + 0.6f * light);
                return new Color(0.62f * k, 0.42f * k, 0.32f * k, 1f);
            });
        }

        void CreatePlayer()
        {
            var go = new GameObject("Nave");
            player = go.transform;
            playerSr = go.AddComponent<SpriteRenderer>();
            playerSr.sprite = shipSprite;
            playerSr.color = ShipColor;
            playerSr.sortingOrder = 5;
            player.localScale = Vector3.one * 0.9f;

            var flameGo = new GameObject("Chama");
            flame = flameGo.transform;
            flame.SetParent(player, false);
            flame.localPosition = new Vector3(0f, -0.42f, 0f);
            flameSr = flameGo.AddComponent<SpriteRenderer>();
            flameSr.sprite = glowSprite;
            flameSr.color = new Color(1f, 0.6f, 0.2f, 0.9f);
            flameSr.sortingOrder = 4;

            player.position = new Vector3(0f, PlayerY, 0f);
            targetX = 0f;
        }

        float PlayerY => -HalfHeight + PlayerOffsetFromBottom;

        void CreateBackground()
        {
            for (int i = 0; i < 70; i++)
            {
                var go = new GameObject("Fundo");
                var sr = go.AddComponent<SpriteRenderer>();
                sr.sprite = glowSprite;
                sr.sortingOrder = 0;
                float depth = Random.value;
                go.transform.localScale = Vector3.one * Mathf.Lerp(0.08f, 0.22f, depth);
                go.transform.position = new Vector3(
                    Random.Range(-HalfWidth, HalfWidth) * 1.2f,
                    Random.Range(-HalfHeight, HalfHeight), 0f);
                bgStars.Add(new BgStar
                {
                    T = go.transform,
                    Sr = sr,
                    Speed = Mathf.Lerp(0.2f, 1.2f, depth),
                    Phase = Random.Range(0f, 10f),
                    BaseAlpha = Mathf.Lerp(0.35f, 0.9f, depth),
                });
            }
        }

        void CreateAudio()
        {
            audioSrc = gameObject.AddComponent<AudioSource>();
            audioSrc.playOnAwake = false;
            collectClip = MakeTone("coletar", 880f, 1760f, 0.14f, 0.35f, 0f);
            hitClip = MakeTone("batida", 220f, 60f, 0.35f, 0.6f, 0.7f);
            gameOverClip = MakeTone("fim", 440f, 90f, 0.8f, 0.45f, 0.1f);
            startClip = MakeTone("inicio", 523f, 1046f, 0.2f, 0.3f, 0f);
        }

        // ===================================================================
        // Loop principal
        // ===================================================================

        void Update()
        {
            float dt = Time.deltaTime;
            stateTimer += dt;

            UpdateBackground(dt);
            UpdateParticles(dt);
            UpdateFlame();

            // Botão "voltar" do Android
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                if (state == State.Playing) GoToMenu();
                else Application.Quit();
            }

            switch (state)
            {
                case State.Menu:
                    player.position = new Vector3(
                        Mathf.Sin(Time.time * 1.2f) * 0.6f,
                        PlayerY + Mathf.Sin(Time.time * 2.4f) * 0.1f, 0f);
                    player.rotation = Quaternion.Euler(0f, 0f, -Mathf.Cos(Time.time * 1.2f) * 10f);
                    if (stateTimer > 0.3f && TapDown()) StartGame();
                    break;

                case State.Playing:
                    UpdatePlaying(dt);
                    break;

                case State.GameOver:
                    UpdateFallers(dt, false);
                    if (stateTimer > 1f && TapDown()) StartGame();
                    break;
            }

            // Tremida da câmera ao levar dano
            if (shake > 0f)
            {
                shake -= dt;
                float s = Mathf.Max(shake, 0f) * 0.5f;
                cam.transform.position = new Vector3(Random.Range(-s, s), Random.Range(-s, s), -10f);
            }
            else
            {
                cam.transform.position = new Vector3(0f, 0f, -10f);
            }
        }

        void UpdatePlaying(float dt)
        {
            elapsed += dt;

            // +1 ponto por segundo sobrevivido
            scoreTimer += dt;
            while (scoreTimer >= 1f)
            {
                scoreTimer -= 1f;
                score += 1;
            }

            // Controle: toque/mouse define o alvo; setas também funcionam
            if (TryGetPointer(out Vector2 screenPos))
            {
                Vector3 world = cam.ScreenToWorldPoint(new Vector3(screenPos.x, screenPos.y, 10f));
                targetX = world.x;
            }
            if (Input.GetKey(KeyCode.LeftArrow) || Input.GetKey(KeyCode.A)) targetX = player.position.x - 1f;
            if (Input.GetKey(KeyCode.RightArrow) || Input.GetKey(KeyCode.D)) targetX = player.position.x + 1f;

            float limit = HalfWidth - 0.45f;
            targetX = Mathf.Clamp(targetX, -limit, limit);
            float oldX = player.position.x;
            float newX = Mathf.MoveTowards(oldX, targetX, PlayerMoveSpeed * dt);
            player.position = new Vector3(newX, PlayerY, 0f);

            float vx = dt > 0f ? (newX - oldX) / dt : 0f;
            float tilt = Mathf.Clamp(-vx * 2.5f, -25f, 25f);
            player.rotation = Quaternion.Lerp(player.rotation, Quaternion.Euler(0f, 0f, tilt), 12f * dt);

            // Piscar enquanto invulnerável
            if (invulnerable > 0f)
            {
                invulnerable -= dt;
                bool visible = invulnerable <= 0f || Mathf.Repeat(Time.time * 12f, 1f) > 0.5f;
                playerSr.enabled = visible;
                flameSr.enabled = visible;
            }

            // Novos objetos caindo
            spawnTimer -= dt;
            if (spawnTimer <= 0f)
            {
                Spawn();
                spawnTimer = Mathf.Max(0.22f, 0.85f - elapsed * 0.012f);
            }

            UpdateFallers(dt, true);
        }

        void UpdateFallers(float dt, bool collide)
        {
            float bottom = -HalfHeight - 1.5f;
            Vector2 pp = player.position;

            for (int i = fallers.Count - 1; i >= 0; i--)
            {
                var f = fallers[i];
                f.T.position += Vector3.down * (f.Speed * dt);
                f.T.Rotate(0f, 0f, f.Spin * dt);

                if (collide && Vector2.Distance(pp, f.T.position) < PlayerRadius + f.Radius)
                {
                    if (f.IsStar)
                    {
                        score += PointsPerStar;
                        Burst(f.T.position, StarColor, 16, 4f);
                        Play(collectClip, Random.Range(0.95f, 1.15f));
                        RemoveFaller(i);
                        continue;
                    }
                    if (invulnerable <= 0f)
                    {
                        Vector3 pos = f.T.position;
                        RemoveFaller(i);
                        TakeHit(pos);
                        if (state != State.Playing) return;
                        continue;
                    }
                }

                if (f.T.position.y < bottom) RemoveFaller(i);
            }
        }

        void Spawn()
        {
            bool isStar = Random.value < 0.35f;
            float size = isStar ? 0.75f : Random.Range(0.6f, 1.25f);
            var go = new GameObject(isStar ? "Estrela" : "Meteoro");
            var sr = go.AddComponent<SpriteRenderer>();
            sr.sprite = isStar ? starSprite : meteorSprite;
            sr.color = isStar ? StarColor : Color.white;
            sr.sortingOrder = isStar ? 3 : 2;
            go.transform.localScale = Vector3.one * size;

            float x = Random.Range(-HalfWidth + size * 0.5f, HalfWidth - size * 0.5f);
            go.transform.position = new Vector3(x, HalfHeight + size, 0f);

            float baseSpeed = Mathf.Min(3.2f + elapsed * 0.06f, 11f);
            fallers.Add(new Faller
            {
                T = go.transform,
                IsStar = isStar,
                Radius = size * (isStar ? 0.38f : 0.4f),
                Speed = baseSpeed * (isStar ? 0.85f : Random.Range(0.9f, 1.3f)),
                Spin = isStar ? Random.Range(-90f, 90f) : Random.Range(-200f, 200f),
            });
        }

        void RemoveFaller(int index)
        {
            Destroy(fallers[index].T.gameObject);
            fallers.RemoveAt(index);
        }

        void ClearFallers()
        {
            for (int i = fallers.Count - 1; i >= 0; i--) RemoveFaller(i);
        }

        void TakeHit(Vector3 where)
        {
            lives--;
            shake = 0.35f;
            Burst(where, MeteorDustColor, 18, 5f);
            Play(hitClip, 1f);
#if UNITY_ANDROID || UNITY_IOS
            Handheld.Vibrate();
#endif
            if (lives <= 0) EndGame();
            else invulnerable = InvulnerableTime;
        }

        // ===================================================================
        // Estados
        // ===================================================================

        void StartGame()
        {
            ClearFallers();
            score = 0;
            lives = StartLives;
            elapsed = 0f;
            scoreTimer = 0f;
            spawnTimer = 0.6f;
            invulnerable = 0f;
            newRecord = false;
            targetX = 0f;
            player.position = new Vector3(0f, PlayerY, 0f);
            player.rotation = Quaternion.identity;
            playerSr.enabled = true;
            flameSr.enabled = true;
            state = State.Playing;
            stateTimer = 0f;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;
            Play(startClip, 1f);
        }

        void EndGame()
        {
            state = State.GameOver;
            stateTimer = 0f;
            playerSr.enabled = false;
            flameSr.enabled = false;
            Burst(player.position, ShipColor, 40, 6f);
            shake = 0.6f;
            Play(gameOverClip, 1f);

            if (score > highScore)
            {
                highScore = score;
                newRecord = true;
                PlayerPrefs.SetInt(HighScoreKey, highScore);
                PlayerPrefs.Save();
            }
            Screen.sleepTimeout = SleepTimeout.SystemSetting;
        }

        void GoToMenu()
        {
            ClearFallers();
            state = State.Menu;
            stateTimer = 0f;
            playerSr.enabled = true;
            flameSr.enabled = true;
            Screen.sleepTimeout = SleepTimeout.SystemSetting;
        }

        // ===================================================================
        // Efeitos
        // ===================================================================

        void UpdateBackground(float dt)
        {
            float speedMul = state == State.Playing ? 1f + elapsed * 0.02f : 1f;
            float top = HalfHeight + 0.2f;
            foreach (var s in bgStars)
            {
                Vector3 p = s.T.position;
                p.y -= s.Speed * speedMul * dt;
                if (p.y < -top)
                {
                    p.y = top;
                    p.x = Random.Range(-HalfWidth, HalfWidth) * 1.2f;
                }
                s.T.position = p;
                float a = s.BaseAlpha * (0.7f + 0.3f * Mathf.Sin(Time.time * 3f + s.Phase));
                s.Sr.color = new Color(1f, 1f, 1f, a);
            }
        }

        void UpdateFlame()
        {
            float f = 0.35f + Mathf.PerlinNoise(Time.time * 15f, 0f) * 0.25f;
            flame.localScale = new Vector3(f, f * 1.4f, 1f);
        }

        void Burst(Vector3 pos, Color color, int count, float speed)
        {
            for (int i = 0; i < count; i++)
            {
                var go = new GameObject("Particula");
                var sr = go.AddComponent<SpriteRenderer>();
                sr.sprite = glowSprite;
                sr.color = color;
                sr.sortingOrder = 6;
                go.transform.position = pos;
                float life = Random.Range(0.35f, 0.8f);
                float size = Random.Range(0.15f, 0.4f);
                go.transform.localScale = Vector3.one * size;
                Vector2 dir = Random.insideUnitCircle.normalized;
                particles.Add(new Particle
                {
                    T = go.transform,
                    Sr = sr,
                    Color = color,
                    Vel = dir * Random.Range(speed * 0.3f, speed),
                    Life = life,
                    MaxLife = life,
                    Size = size,
                });
            }
        }

        void UpdateParticles(float dt)
        {
            for (int i = particles.Count - 1; i >= 0; i--)
            {
                var p = particles[i];
                p.Life -= dt;
                if (p.Life <= 0f)
                {
                    Destroy(p.T.gameObject);
                    particles.RemoveAt(i);
                    continue;
                }
                p.T.position += p.Vel * dt;
                p.Vel *= Mathf.Max(0f, 1f - 2.5f * dt);
                float k = p.Life / p.MaxLife;
                p.T.localScale = Vector3.one * (p.Size * (0.4f + 0.6f * k));
                var c = p.Color;
                c.a = k;
                p.Sr.color = c;
            }
        }

        void Play(AudioClip clip, float pitch)
        {
            if (clip == null || audioSrc == null) return;
            audioSrc.pitch = pitch;
            audioSrc.PlayOneShot(clip);
        }

        // ===================================================================
        // Entrada (toque / mouse)
        // ===================================================================

        static bool TapDown()
        {
            if (Input.GetMouseButtonDown(0)) return true;
            for (int i = 0; i < Input.touchCount; i++)
                if (Input.GetTouch(i).phase == TouchPhase.Began) return true;
            return Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.Return);
        }

        static bool TryGetPointer(out Vector2 screenPos)
        {
            if (Input.touchCount > 0)
            {
                screenPos = Input.GetTouch(0).position;
                return true;
            }
            if (Input.GetMouseButton(0))
            {
                screenPos = Input.mousePosition;
                return true;
            }
            screenPos = default;
            return false;
        }

        // ===================================================================
        // Interface (textos)
        // ===================================================================

        void OnGUI()
        {
            EnsureStyles();

            Rect safe = Screen.safeArea;
            float top = Screen.height - safe.yMax; // GUI usa origem no topo
            float scale = UiScale;
            float pad = 18f * scale;
            float w = Screen.width;
            float h = Screen.height;

            switch (state)
            {
                case State.Playing:
                {
                    var r = new Rect(safe.x + pad, top + pad, safe.width - pad * 2f, 60f * scale);
                    ShadowLabel(r, "Pontos: " + score, hudLeftStyle);
                    ShadowLabel(r, "Vidas: " + lives, hudRightStyle);
                    break;
                }

                case State.Menu:
                {
                    ShadowLabel(new Rect(0, h * 0.16f, w, 200f * scale), "CHUVA DE\nESTRELAS", titleStyle);
                    ShadowLabel(new Rect(pad, h * 0.40f, w - pad * 2f, 160f * scale),
                        "Arraste o dedo para mover a nave.\nPegue as estrelas e desvie dos meteoros!",
                        smallStyle);
                    if (Mathf.Repeat(Time.time, 1.2f) < 0.8f)
                        ShadowLabel(new Rect(0, h * 0.55f, w, 60f * scale), "Toque para jogar", bigStyle);
                    if (highScore > 0)
                        ShadowLabel(new Rect(0, h * 0.63f, w, 50f * scale), "Recorde: " + highScore, midStyle);
                    break;
                }

                case State.GameOver:
                {
                    ShadowLabel(new Rect(0, h * 0.22f, w, 100f * scale), "FIM DE JOGO", titleStyle);
                    ShadowLabel(new Rect(0, h * 0.36f, w, 60f * scale), "Pontos: " + score, bigStyle);
                    ShadowLabel(new Rect(0, h * 0.43f, w, 50f * scale),
                        newRecord ? "NOVO RECORDE!" : "Recorde: " + highScore, midStyle);
                    if (stateTimer > 1f && Mathf.Repeat(Time.time, 1.2f) < 0.8f)
                        ShadowLabel(new Rect(0, h * 0.55f, w, 60f * scale), "Toque para jogar de novo", bigStyle);
                    break;
                }
            }
        }

        float UiScale => Mathf.Min(Screen.width / 540f, Screen.height / 960f);

        void EnsureStyles()
        {
            if (stylesForHeight == Screen.height && titleStyle != null) return;
            stylesForHeight = Screen.height;
            float s = UiScale;

            titleStyle = MakeStyle(Mathf.RoundToInt(64 * s), TextAnchor.MiddleCenter, StarColor, FontStyle.Bold);
            bigStyle = MakeStyle(Mathf.RoundToInt(38 * s), TextAnchor.MiddleCenter, Color.white, FontStyle.Bold);
            midStyle = MakeStyle(Mathf.RoundToInt(30 * s), TextAnchor.MiddleCenter, ShipColor, FontStyle.Normal);
            smallStyle = MakeStyle(Mathf.RoundToInt(26 * s), TextAnchor.UpperCenter, new Color(0.85f, 0.9f, 1f), FontStyle.Normal);
            hudLeftStyle = MakeStyle(Mathf.RoundToInt(34 * s), TextAnchor.UpperLeft, Color.white, FontStyle.Bold);
            hudRightStyle = MakeStyle(Mathf.RoundToInt(34 * s), TextAnchor.UpperRight, new Color(1f, 0.55f, 0.55f), FontStyle.Bold);
        }

        static GUIStyle MakeStyle(int size, TextAnchor anchor, Color color, FontStyle fontStyle)
        {
            var st = new GUIStyle(GUI.skin.label)
            {
                fontSize = Mathf.Max(size, 10),
                alignment = anchor,
                wordWrap = true,
                fontStyle = fontStyle,
                richText = false,
            };
            st.normal.textColor = color;
            return st;
        }

        static void ShadowLabel(Rect r, string text, GUIStyle style)
        {
            Color original = style.normal.textColor;
            float o = Mathf.Max(1f, style.fontSize * 0.06f);
            style.normal.textColor = new Color(0f, 0f, 0f, 0.6f);
            GUI.Label(new Rect(r.x + o, r.y + o, r.width, r.height), text, style);
            style.normal.textColor = original;
            GUI.Label(r, text, style);
        }

        // ===================================================================
        // Geração procedural de imagens e sons
        // ===================================================================

        delegate Color PixelShader(float u, float v);

        /// Cria um sprite de 1x1 unidade desenhado por uma função (u, v em -0.5..0.5),
        /// com suavização de bordas por superamostragem.
        static Sprite MakeSprite(int size, PixelShader shader)
        {
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, false)
            {
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear,
            };
            const int ss = 3;
            var pixels = new Color[size * size];
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    float r = 0f, g = 0f, b = 0f, a = 0f;
                    for (int sy = 0; sy < ss; sy++)
                    {
                        for (int sx = 0; sx < ss; sx++)
                        {
                            float u = (x + (sx + 0.5f) / ss) / size - 0.5f;
                            float v = (y + (sy + 0.5f) / ss) / size - 0.5f;
                            Color c = shader(u, v);
                            r += c.r * c.a;
                            g += c.g * c.a;
                            b += c.b * c.a;
                            a += c.a;
                        }
                    }
                    pixels[y * size + x] = a > 0f
                        ? new Color(r / a, g / a, b / a, a / (ss * ss))
                        : new Color(1f, 1f, 1f, 0f);
                }
            }
            tex.SetPixels(pixels);
            tex.Apply(false, true);
            return Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), size);
        }

        static bool InPolygon(Vector2[] poly, float x, float y)
        {
            bool inside = false;
            for (int i = 0, j = poly.Length - 1; i < poly.Length; j = i++)
            {
                if ((poly[i].y > y) != (poly[j].y > y) &&
                    x < (poly[j].x - poly[i].x) * (y - poly[i].y) / (poly[j].y - poly[i].y) + poly[i].x)
                {
                    inside = !inside;
                }
            }
            return inside;
        }

        /// Gera um efeito sonoro simples (varredura de frequência + ruído opcional).
        static AudioClip MakeTone(string name, float freqStart, float freqEnd, float duration, float volume, float noise)
        {
            const int rate = 44100;
            int samples = Mathf.Max(1, (int)(rate * duration));
            var data = new float[samples];
            float phase = 0f;
            var rng = new System.Random(name.GetHashCode());
            for (int i = 0; i < samples; i++)
            {
                float t = (float)i / samples;
                float freq = Mathf.Lerp(freqStart, freqEnd, t);
                phase += 2f * Mathf.PI * freq / rate;
                float tone = Mathf.Sin(phase) > 0f ? 0.6f : -0.6f;       // onda quadrada suave
                tone = Mathf.Lerp(tone, Mathf.Sin(phase), 0.5f);
                float n = (float)(rng.NextDouble() * 2.0 - 1.0);
                float attack = Mathf.Clamp01(i / (rate * 0.005f));
                float env = (1f - t) * (1f - t) * attack;
                data[i] = Mathf.Lerp(tone, n, noise) * env * volume;
            }
            var clip = AudioClip.Create(name, samples, 1, rate, false);
            clip.SetData(data, 0);
            return clip;
        }
    }
}
