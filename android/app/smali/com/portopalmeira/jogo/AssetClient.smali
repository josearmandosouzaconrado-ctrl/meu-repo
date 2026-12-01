.class public Lcom/portopalmeira/jogo/AssetClient;
.super Landroid/webkit/WebViewClient;

# Serve os arquivos de assets/www em https://appassets.androidplatform.net/ (módulos ES e fetch funcionam).

.field private assets:Landroid/content/res/AssetManager;

.method public constructor <init>(Landroid/content/res/AssetManager;)V
    .registers 2
    invoke-direct {p0}, Landroid/webkit/WebViewClient;-><init>()V
    iput-object p1, p0, Lcom/portopalmeira/jogo/AssetClient;->assets:Landroid/content/res/AssetManager;
    return-void
.end method

.method public shouldInterceptRequest(Landroid/webkit/WebView;Landroid/webkit/WebResourceRequest;)Landroid/webkit/WebResourceResponse;
    .registers 9
    invoke-interface {p2}, Landroid/webkit/WebResourceRequest;->getUrl()Landroid/net/Uri;
    move-result-object v0
    invoke-virtual {v0}, Landroid/net/Uri;->getHost()Ljava/lang/String;
    move-result-object v1
    const-string v2, "appassets.androidplatform.net"
    invoke-virtual {v2, v1}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z
    move-result v1
    if-eqz v1, :pass

    invoke-virtual {v0}, Landroid/net/Uri;->getPath()Ljava/lang/String;
    move-result-object v1
    const/4 v2, 0x1
    invoke-virtual {v1, v2}, Ljava/lang/String;->substring(I)Ljava/lang/String;
    move-result-object v1
    invoke-static {v1}, Lcom/portopalmeira/jogo/AssetClient;->mime(Ljava/lang/String;)Ljava/lang/String;
    move-result-object v3

    :try_start
    iget-object v4, p0, Lcom/portopalmeira/jogo/AssetClient;->assets:Landroid/content/res/AssetManager;
    new-instance v5, Ljava/lang/StringBuilder;
    invoke-direct {v5}, Ljava/lang/StringBuilder;-><init>()V
    const-string v2, "www/"
    invoke-virtual {v5, v2}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;
    invoke-virtual {v5, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;
    invoke-virtual {v5}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;
    move-result-object v5
    invoke-virtual {v4, v5}, Landroid/content/res/AssetManager;->open(Ljava/lang/String;)Ljava/io/InputStream;
    move-result-object v4
    :try_end
    .catch Ljava/io/IOException; {:try_start .. :try_end} :notfound

    new-instance v5, Landroid/webkit/WebResourceResponse;
    const-string v2, "utf-8"
    invoke-direct {v5, v3, v2, v4}, Landroid/webkit/WebResourceResponse;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/io/InputStream;)V
    return-object v5

    :notfound
    const/4 v0, 0x0
    return-object v0

    :pass
    const/4 v0, 0x0
    return-object v0
.end method

.method private static mime(Ljava/lang/String;)Ljava/lang/String;
    .registers 3
    const-string v0, ".js"
    invoke-virtual {p0, v0}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z
    move-result v1
    if-eqz v1, :n1
    const-string v0, "text/javascript"
    return-object v0
    :n1
    const-string v0, ".html"
    invoke-virtual {p0, v0}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z
    move-result v1
    if-eqz v1, :n2
    const-string v0, "text/html"
    return-object v0
    :n2
    const-string v0, ".css"
    invoke-virtual {p0, v0}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z
    move-result v1
    if-eqz v1, :n3
    const-string v0, "text/css"
    return-object v0
    :n3
    const-string v0, ".json"
    invoke-virtual {p0, v0}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z
    move-result v1
    if-eqz v1, :n4
    const-string v0, "application/json"
    return-object v0
    :n4
    const-string v0, ".glb"
    invoke-virtual {p0, v0}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z
    move-result v1
    if-eqz v1, :n5
    const-string v0, "model/gltf-binary"
    return-object v0
    :n5
    const-string v0, ".png"
    invoke-virtual {p0, v0}, Ljava/lang/String;->endsWith(Ljava/lang/String;)Z
    move-result v1
    if-eqz v1, :n6
    const-string v0, "image/png"
    return-object v0
    :n6
    const-string v0, "application/octet-stream"
    return-object v0
.end method
