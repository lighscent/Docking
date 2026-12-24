const express = require("express");
const createDockerClient = require("../lib/dockerClient");

const router = express.Router();
const docker = createDockerClient();

async function containersPage(req, res) {
    const containers = await docker.listContainers({ all: true });
    res.render("containers", { containers, active: "containers" });
}

router.get("/containers", containersPage);

router.get("/containers/:id", async (req, res) => {
    const containers = await docker.listContainers({ all: true });
    const container = containers.find((c) => c.Id === req.params.id || c.Id.startsWith(req.params.id));
    if (!container) return res.status(404).send("Container not found");
    res.render("container", { container, active: "containers" });
});

router.get("/images", async (req, res) => {
    const images = await docker.listImages();
    res.render("images", { images, active: "images" });
});

module.exports = router;
module.exports.containersPage = containersPage;
