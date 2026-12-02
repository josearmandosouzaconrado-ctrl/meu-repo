using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace ChuvaDeEstrelas.EditorTools
{
    /// <summary>
    /// Gera o APK sem precisar abrir a Unity.
    /// É chamado pelo GitHub Actions (GameCI) com:
    ///   -executeMethod ChuvaDeEstrelas.EditorTools.AndroidBuilder.BuildApk
    /// Também aparece no menu "Build > Gerar APK Android" caso um dia você abra o editor.
    /// </summary>
    public static class AndroidBuilder
    {
        const string ScenePath = "Assets/Scenes/Main.unity";
        const string DefaultOutput = "Builds/Android/ChuvaDeEstrelas.apk";

        [MenuItem("Build/Gerar APK Android")]
        public static void BuildApk()
        {
            try
            {
                CreateMainScene();
                ConfigurePlayer();

                string output = GetArg("-customBuildPath");
                if (string.IsNullOrEmpty(output)) output = DefaultOutput;
                if (!output.EndsWith(".apk", StringComparison.OrdinalIgnoreCase)) output += ".apk";
                string dir = Path.GetDirectoryName(output);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);

                var options = new BuildPlayerOptions
                {
                    scenes = new[] { ScenePath },
                    locationPathName = output,
                    target = BuildTarget.Android,
                    targetGroup = BuildTargetGroup.Android,
                    options = BuildOptions.None,
                };

                Debug.Log("[AndroidBuilder] Gerando APK em: " + output);
                BuildReport report = BuildPipeline.BuildPlayer(options);
                BuildSummary summary = report.summary;

                if (summary.result != BuildResult.Succeeded)
                {
                    Debug.LogError("[AndroidBuilder] Falha na build: " + summary.result +
                                   " (" + summary.totalErrors + " erros)");
                    ExitIfBatch(1);
                    return;
                }

                Debug.Log("[AndroidBuilder] APK gerado com sucesso! Tamanho: " +
                          (summary.totalSize / (1024f * 1024f)).ToString("0.0") + " MB");
                ExitIfBatch(0);
            }
            catch (Exception e)
            {
                Debug.LogException(e);
                ExitIfBatch(1);
            }
        }

        /// Cria a cena principal só com a câmera e o objeto do jogo.
        static void CreateMainScene()
        {
            Directory.CreateDirectory(Path.GetDirectoryName(ScenePath));
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            var cam = camGo.AddComponent<Camera>();
            cam.orthographic = true;
            cam.orthographicSize = 5f;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.03f, 0.05f, 0.13f);
            camGo.transform.position = new Vector3(0f, 0f, -10f);
            camGo.AddComponent<AudioListener>();

            new GameObject("Game").AddComponent<Game>();

            // Um SpriteRenderer salvo na cena garante que o shader de sprites entre no APK.
            var keep = new GameObject("ShaderKeep");
            keep.AddComponent<SpriteRenderer>();

            if (!EditorSceneManager.SaveScene(scene, ScenePath))
                throw new Exception("Não foi possível salvar a cena em " + ScenePath);

            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
        }

        static void ConfigurePlayer()
        {
            PlayerSettings.companyName = "MeuEstudio";
            PlayerSettings.productName = "Chuva de Estrelas";
            PlayerSettings.SetApplicationIdentifier(BuildTargetGroup.Android, "com.meuestudio.chuvadeestrelas");

            string version = GetArg("-buildVersion");
            if (!string.IsNullOrEmpty(version)) PlayerSettings.bundleVersion = version;

            string versionCode = GetArg("-androidVersionCode");
            if (int.TryParse(versionCode, out int code) && code > 0)
                PlayerSettings.Android.bundleVersionCode = code;

            PlayerSettings.defaultInterfaceOrientation = UIOrientation.Portrait;
            PlayerSettings.allowedAutorotateToPortrait = true;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            PlayerSettings.allowedAutorotateToLandscapeLeft = false;
            PlayerSettings.allowedAutorotateToLandscapeRight = false;

            // IL2CPP + ARM64 é necessário para celulares Android atuais (64 bits).
            PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARMv7 | AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel23;
            PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevelAuto;

            EditorUserBuildSettings.buildAppBundle = false; // APK, não AAB
            AssetDatabase.SaveAssets();
        }

        static string GetArg(string name)
        {
            string[] args = Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length - 1; i++)
                if (args[i] == name) return args[i + 1];
            return null;
        }

        static void ExitIfBatch(int code)
        {
            if (Application.isBatchMode) EditorApplication.Exit(code);
        }
    }
}
