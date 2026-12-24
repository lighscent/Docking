async function actionContainer(id, action) {
    const method = action === "remove" ? "DELETE" : "POST";
    const res = await fetch(`/api/containers/${id}/${action}`, { method });
    if (!res.ok) {
        const error = (await res.json().catch(() => ({}))).error || res.statusText;
        return alert(`Failed: ${error}`);
    }
    location.reload();
}

async function pullImage() {
    const name = document.getElementById("imageName").value.trim();
    if (!name) return alert("Enter an image name");

    const res = await fetch(`/api/images/pull?name=${encodeURIComponent(name)}`, { method: "POST" });
    if (!res.ok) {
        const err = (await res.json().catch(() => ({}))).error || res.statusText;
        return alert(`Pull failed: ${err}`);
    }

    alert("Image pulled");
    location.reload();
}

function applyContainerFilters() {
    const query = document.getElementById("containerFilter").value.trim().toLowerCase();
    const active = document.querySelector(".filter-tab.is-active").dataset.filter;
    let visible = 0;

    document.querySelectorAll("article[data-state]").forEach((card) => {
        const matchesState = active === "all" || card.dataset.state === active;
        const haystack = `${card.dataset.name} ${card.dataset.image} ${card.dataset.state}`.toLowerCase();
        const show = matchesState && (!query || haystack.includes(query));
        card.classList.toggle("hidden", !show);
        if (show) visible++;
    });
    document.getElementById("emptyState").classList.toggle("hidden", visible > 0);
}

const filterInput = document.getElementById("containerFilter");
if (filterInput) {
    filterInput.addEventListener("input", applyContainerFilters);
    document.querySelectorAll(".filter-tab").forEach((tab) => {
        tab.addEventListener("click", () => {
            document.querySelectorAll(".filter-tab").forEach((t) => t.classList.remove("is-active"));
            tab.classList.add("is-active");
            applyContainerFilters();
        });
    });
}
