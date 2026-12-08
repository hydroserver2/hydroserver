---
v1Notice: true
---

# Managing Site Metadata

The Data Management Web App provides straightforward user interfaces for creating the metadata for monitoring sites. Once metadata for a site and the datastreams measured at that site have been set up, observational data can be loaded into the site's datastreams.

## Creating a Monitoring Site

Creating and finding monitoring sites is done on the **Browse monitoring sites** page in the Data Management App. The page combines a map with a searchable site panel. You can filter sites by workspace, site type, or additional metadata, and selecting a site reveals a link to its details page. The **Color markers by** control can group map markers by workspace, site type, or the values of a selected metadata tag without changing the active site filters.

To create a new site, sign in, expand the monitoring-sites panel if needed, and click the **Create Site** button. This will launch the **Create Site** window, where you first select the workspace the site belongs to.

In this form, you can create the basic metadata for a monitoring site. Type or select the following attributes on the form:

- Site Code: A brief and unique text code identifying your site.
- Site Name: A longer text name for your site.
- Site Description: A description of your monitoring site.
- Site Type: A descriptive type for your site.

You can choose whether you want to include a data disclaimer to be displayed on your site's landing page. Default text is provided, but you can edit it if you wish.

For the Site's location, you can zoom in on the map and click on the site's location. This will automatically populate the latitude, longitude, elevation, state/province/region, county/district, and country. You can also type those attributes in if you know them.

With this minimum metadata, you can click the 'Save' button to save the monitoring site.

<img src="/data-management-app/create-site.png" alt="Create site form" class="img-white-bg">

## Additional Metadata

The basic metadata for a monitoring site come from the Observations Data Model (ODM). However, you may have additional metadata elements you want to add to your site. You can add these as "Tags" on the site's landing page. Each tag has a key and a value. For example, the following key-value pair would indicate that this site has an install date of May 1, 2026.

Key: "Install Date"
Value: "05/01/2026"

To add or change tags, open the site's landing page and click **Edit tags** on the **Tags** card. Click **Add tag**, enter a key and a value, and click **Save tag**. While you type, the key and value fields suggest keys and values already used in the workspace, which helps keep tags consistent across sites. Each tag saves on its own, so you can also use the edit and delete buttons next to any tag to change or remove it. Click **Done** when you are finished.

Tags can be simple key-value pairs as above, or the value could be a URL pointing to a document with additional site details. For example:

Key: "Maintenance Log"
Value: "http://www.url.com/maintenancelog.pdf"

Where URLs are used in the Value element, they are hyperlinked and made clickable on the site's landing page. When a site has many tags, a filter box appears on the **Tags** card so you can find a tag by its key or value. On the **Browse monitoring sites** page, you can also filter sites by a tag and color the map markers by its values.

<img src="/data-management-app/site-tags.png" alt="Tags card in edit mode" class="img-white-bg">

## Photos and Linked Resources

Photos, documents, and links to other web pages are managed on the **Linked resources** tab of the site's landing page. Click **Add resource** to open the **Add linked resource** form. Enter a name, choose a resource type (choose **Photo** for site photos), and either upload a file or enter an external URL. You can also add an optional description. To add several photos at once, drag JPEG or PNG images from your computer onto the **Linked resources** tab.

Use the search box, the **Type** and **Source** filters, and the sort menu to find resources on sites with many of them. **Display more** shows each resource's type, description, and file name or address. Use the buttons next to a resource to download it, edit it, or delete it.

<img src="/data-management-app/site-linked-resources.png" alt="Linked resources tab" class="img-white-bg">

Photos are also shown in the **Photos** card at the top of the site's landing page. Click a photo to view it larger, and click **View all** to see every photo on the **Linked resources** tab.

**NOTE**: Uploading files is available only when the HydroServer administrator has enabled file storage for the instance. Otherwise, linked resources can only be links to files hosted elsewhere.

## Deleting a Site

You can delete a site by navigating to its landing page and clicking on the 'Delete site' button at the top right of the page. This will open a dialog warning you that this action will delete the site and all associated datastreams and observations for all users of HydroServer.

**WARNING**: Deleting a site is permanent. If you delete a site, all of the data associated with that site will also be deleted.
